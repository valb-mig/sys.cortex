import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Reader } from '../src/app/reader.ts'
import { Fault } from '../src/core/fault.ts'
import { Memory } from '../src/infra/bus/memory.ts'
import { Store } from '../src/infra/fs/store.ts'
import { DATA, FULL, OPEN, quiet } from './kit.ts'

const setup = async () => {
  const bus = new Memory()
  return { bus, r: new Reader(await Store.open(DATA), bus, quiet) }
}

const missing = (e: Fault) => e.code === 'not_found'

test('public clients never see private projects', async () => {
  const { r } = await setup()
  assert.deepEqual(r.projects(OPEN).map((p) => p.slug), ['alpha'])
  assert.deepEqual(r.featured(OPEN).map((p) => p.slug), ['alpha'])
  assert.throws(() => r.project(OPEN, 'beta'), missing)
  assert.throws(() => r.asset(OPEN, 'beta', 'icon'), missing)
})

test('public clients never see private repos, alone or inside a public project', async () => {
  const { r } = await setup()
  const names = (p: { repos: { name: string }[] }) => p.repos.map((x) => x.name)
  assert.deepEqual(names(r.project(OPEN, 'alpha')), ['ada-tool', 'alpha-web'])
  assert.deepEqual(names(r.projects(OPEN)[0]!), ['ada-tool', 'alpha-web'])
  assert.deepEqual(names(r.featured(OPEN)[0]!), ['ada-tool', 'alpha-web'])
  assert.deepEqual(names(r.project(FULL, 'alpha')), ['ada-tool', 'alpha.secret', 'alpha-web'])
  assert.deepEqual(r.repos(OPEN).map((x) => x.name).sort(), ['ada-tool', 'alpha-web'])
  assert.equal(r.repos(FULL).length, 3)
})

test('serves repo images only to clients that can see the repo', async () => {
  const { r } = await setup()
  assert.match(r.file(OPEN, 'ada-tool/icon'), /repos\/public\/ada-tool\/assets\/icon.svg$/)
  assert.throws(() => r.file(OPEN, 'ada-tool/../../projects/beta/meta.json'), missing)
  assert.throws(() => r.file(OPEN, 'alpha.secret/icon'), missing)
  assert.throws(() => r.file(OPEN, 'nobody/icon'), missing)
})

test('private clients see everything in featured order', async () => {
  const { r } = await setup()
  assert.deepEqual(r.featured(FULL).map((p) => p.slug), ['beta', 'alpha'])
  assert.equal(r.project(FULL, 'beta').name, 'beta')
})

test('every read publishes who read what', async () => {
  const { r, bus } = await setup()
  r.me(OPEN)
  r.project(OPEN, 'alpha')
  r.asset(OPEN, 'alpha', 'shots', '01-home.png')
  assert.throws(() => r.project(OPEN, 'beta'), missing)
  assert.deepEqual(
    bus.seen.map((e) => [e.type, e.client, e.subject.join('/')]),
    [
      ['read', 'site', 'me'],
      ['read', 'site', 'projects/alpha'],
      ['read', 'site', 'projects/alpha/shots/01-home.png'],
      ['read', 'site', 'projects/beta'],
    ],
  )
})

test('protocol topics only match their own keys', async () => {
  const { r } = await setup()
  assert.equal(r.topic(OPEN, 'code', 'naming'), '# Naming\n')
  assert.equal(r.stack(OPEN, 'code', 'php'), '# PHP\n')
  assert.throws(() => r.topic(OPEN, 'code', 'constructor'), missing)
  assert.throws(() => r.stack(OPEN, 'code', 'tostring'), missing)
  assert.throws(() => r.protocol(OPEN, 'ghost'), missing)
})

test('a failing bus never breaks a read', async () => {
  const seen: unknown[] = []
  const bus = { publish: () => Promise.reject(new Error('down')), listen: async () => () => {}, close: async () => {} }
  const r = new Reader(await Store.open(DATA), bus, (e) => seen.push(e))
  assert.equal(r.me(OPEN).name, 'Ada')
  await new Promise((done) => setImmediate(done))
  assert.equal(seen.length, 1)
})
