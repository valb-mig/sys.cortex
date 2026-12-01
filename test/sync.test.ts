import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { subject, sync } from '../src/app/sync.ts'
import { Memory } from '../src/infra/bus/memory.ts'
import { Store } from '../src/infra/fs/store.ts'
import { watch } from '../src/infra/fs/watch.ts'
import { copy, until } from './kit.ts'

test('maps changed paths to read subjects', () => {
  assert.deepEqual(subject('projects/alpha/meta.json'), ['projects', 'alpha'])
  assert.deepEqual(subject('projects/featured.json'), ['projects', 'featured'])
  assert.deepEqual(subject('development/protocol/code/stack/php.md'), ['protocols', 'code'])
  assert.deepEqual(subject('me/about.pt.md'), ['me'])
  assert.deepEqual(subject('cortex.json'), ['cortex'])
  assert.deepEqual(subject('repos/public/corvo/gen/github.json'), ['repos', 'corvo'])
  assert.deepEqual(subject('repos/private/data.cortex/meta.json'), ['repos', 'data.cortex'])
  assert.deepEqual(subject('repos/public/mindblow-org/site/assets/icon.svg'), ['repos', 'mindblow-org', 'site'])
})

test('reloads and publishes changed when a file is edited', async () => {
  const c = await copy()
  const bus = new Memory()
  const errors: unknown[] = []
  const store = await Store.open(c.dir)
  const stop = watch(c.dir, sync(store, bus, (e) => errors.push(e)), 50)
  try {
    const file = join(c.dir, 'projects/alpha/meta.json')
    const d = JSON.parse(await readFile(file, 'utf8'))
    await writeFile(file, JSON.stringify({ ...d, name: 'alpha two' }))
    await until(() => bus.seen.length > 0)
    assert.equal(store.projects()[0]?.name, 'alpha two')
    assert.deepEqual(bus.seen.map((e) => [e.type, e.subject.join('/'), e.client]), [['changed', 'projects/alpha', undefined]])

    await writeFile(file, '{ broken')
    await until(() => errors.length > 0)
    assert.equal(store.projects()[0]?.name, 'alpha two')
    assert.equal(bus.seen.length, 1)
  } finally {
    stop()
    await c.drop()
  }
})
