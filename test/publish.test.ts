import assert from 'node:assert/strict'
import { test } from 'node:test'
import { publish } from '../src/app/publish.ts'
import { queue } from '../src/app/queue.ts'
import { Fault } from '../src/core/fault.ts'
import type { Tree } from '../src/core/tree.ts'
import { Memory } from '../src/infra/bus/memory.ts'
import { Store } from '../src/infra/fs/store.ts'
import { DATA, until } from './kit.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

test('publishes the snapshot and fires an event only on change', async () => {
  const bus = new Memory()
  const put: Tree[] = []
  let changed = true
  const run = publish(() => Store.open(DATA), { put: async (t) => (put.push(t), changed) }, bus, 'https://cortex.test/')
  await run()
  changed = false
  await run()
  assert.equal(put.length, 2)
  assert.ok(put[0]?.has('projects/alpha.json'))
  assert.deepEqual(bus.seen.map((e) => [e.type, e.subject.join('/')]), [['published', 'public']])
})

test('queue runs one at a time and retries until it works', async () => {
  let n = 0
  let live = 0
  let most = 0
  const errors: unknown[] = []
  const q = queue(
    async () => {
      most = Math.max(most, ++live)
      await sleep(10)
      live--
      if (++n < 3) throw new Error('offline')
    },
    (e) => errors.push(e),
    [5],
  )
  void q.go()
  void q.go()
  await until(() => n === 3)
  await sleep(30)
  assert.equal(n, 3)
  assert.equal(most, 1)
  assert.equal(errors.length, 2)
})

test('queue does not retry invalid data', async () => {
  let n = 0
  const q = queue(
    async () => {
      n++
      throw new Fault('invalid', 'bad')
    },
    () => {},
    [5],
  )
  await q.go()
  await sleep(30)
  assert.equal(n, 1)
})
