import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { jetstreamManager } from '@nats-io/jetstream'
import { connect } from '@nats-io/transport-node'
import { event, topic } from '../src/core/event.ts'
import { Nats } from '../src/infra/bus/nats.ts'

const BIN = process.env.NATS_BIN ?? (process.env.PATH ?? '').split(':').map((d) => join(d, 'nats-server')).find((f) => existsSync(f))
const PASS = 'test-pass-0123456789'
const MACHINE = 'machine-pass-0123456789'

const free = () =>
  new Promise<number>((done) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo
      s.close(() => done(port))
    })
  })

test('publishes events into the stream with the deploy config', { skip: !BIN && 'nats-server not found', timeout: 20_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cortex-nats-'))
  const port = await free()
  const conf = (await readFile(join(import.meta.dirname, '../deploy/nats.conf'), 'utf8'))
    .replace('__PORT__', String(port))
    .replace('__STATE__', join(dir, 'js'))
    .replace('__PASS__', PASS)
    .replace('__MACHINE__', MACHINE)
  await writeFile(join(dir, 'nats.conf'), conf)
  const server = spawn(BIN!, ['-c', join(dir, 'nats.conf')], { stdio: 'ignore' })
  const opts = { url: `nats://127.0.0.1:${port}`, user: 'sys', pass: PASS, stream: 'CORTEX', age: 60e9 }
  try {
    const bus = await Nats.open(opts)
    const e = event('read', ['projects', 'social.grid'], 'site')
    await bus.publish(e)
    await bus.publish(e)
    await bus.close()

    const again = await Nats.open(opts)
    await again.close()

    const nc = await connect({ servers: opts.url, user: 'sys', pass: PASS })
    const jsm = await jetstreamManager(nc)
    const m = await jsm.streams.getMessage('CORTEX', { last_by_subj: topic(e) })
    assert.deepEqual(m?.json(), e)
    const info = await jsm.streams.info('CORTEX')
    assert.equal(info.state.messages, 1)
    assert.deepEqual(info.config.subjects, ['cortex.>'])
    await nc.close()
  } finally {
    server.kill()
    await rm(dir, { recursive: true, force: true })
  }
})

test('machine may only publish live events, and sys hears them', { skip: !BIN && 'nats-server not found', timeout: 20_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cortex-nats-'))
  const port = await free()
  const conf = (await readFile(join(import.meta.dirname, '../deploy/nats.conf'), 'utf8'))
    .replace('__PORT__', String(port))
    .replace('__STATE__', join(dir, 'js'))
    .replace('__PASS__', PASS)
    .replace('__MACHINE__', MACHINE)
  await writeFile(join(dir, 'nats.conf'), conf)
  const server = spawn(BIN!, ['-c', join(dir, 'nats.conf')], { stdio: 'ignore' })
  const url = `nats://127.0.0.1:${port}`
  const open: { close(): Promise<unknown> }[] = []
  try {
    const bus = await Nats.open({ url, user: 'sys', pass: PASS, stream: 'CORTEX', age: 60e9 })
    open.push(bus)
    const machine = await connect({ servers: url, user: 'machine', pass: MACHINE })
    open.push(machine)
    const live = { ...event('live', ['music'], 'machine'), data: { state: 'playing', title: 'Song' } }
    machine.publish(topic(live), JSON.stringify(live))
    machine.publish('cortex.read.me', JSON.stringify(event('read', ['me'], 'machine')))
    await machine.flush()

    const heard: string[] = []
    const errors: unknown[] = []
    const stop = await bus.listen('cortex.live.>', (e) => heard.push(`${e.client}:${(e.data as { title: string }).title}`), (e) => errors.push(e))
    const deadline = Date.now() + 3000
    while (!heard.length && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20))
    stop()
    assert.deepEqual(heard, ['machine:Song'])
    assert.deepEqual(errors, [])

    const nc = await connect({ servers: url, user: 'sys', pass: PASS })
    open.push(nc)
    const jsm = await jetstreamManager(nc)
    assert.equal(await jsm.streams.getMessage('CORTEX', { last_by_subj: 'cortex.read.me' }), null)
    assert.ok((await machine.subscribe('cortex.>').closed) instanceof Error)
  } finally {
    for (const c of open.reverse()) await c.close().catch(() => {})
    server.kill()
    await rm(dir, { recursive: true, force: true })
  }
})
