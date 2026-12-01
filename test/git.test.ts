import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Tree } from '../src/core/tree.ts'
import { Store } from '../src/infra/fs/store.ts'
import { checkout, head } from '../src/infra/git/head.ts'
import { Mirror } from '../src/infra/git/mirror.ts'
import { DATA, quiet, repo, sh, temp, until } from './kit.ts'

test('mirror pushes one commit, only when the tree changes', async () => {
  const t = await temp()
  try {
    const bare = join(t.dir, 'public.git')
    await sh(t.dir, 'init', '-q', '--bare', '-b', 'main', bare)
    const m = new Mirror({ dir: join(t.dir, 'work'), repo: bare })
    const tree: Tree = new Map([
      ['a.json', { text: '1\n' }],
      ['x/icon.svg', { file: join(DATA, 'projects/alpha/assets/icon.svg') }],
    ])
    assert.equal(await m.put(tree), true)
    assert.equal(await m.put(tree), false)
    tree.delete('a.json')
    assert.equal(await m.put(tree), true)
    assert.equal(await sh(bare, 'rev-list', '--count', 'main'), '1')
    assert.equal(await sh(bare, 'ls-tree', '-r', '--name-only', 'main'), 'x/icon.svg')
    assert.equal(await new Mirror({ dir: join(t.dir, 'fresh'), repo: bare }).put(tree), false)
  } finally {
    await t.drop()
  }
})

test('mirror refuses paths that leave its folder', async () => {
  const t = await temp()
  try {
    const m = new Mirror({ dir: join(t.dir, 'work'), repo: join(t.dir, 'none.git') })
    for (const p of ['../out', '/etc/x', 'a/../../b', '.git/config', 'a//b']) {
      await assert.rejects(m.put(new Map([[p, { text: '' }]])), /unsafe path/)
    }
  } finally {
    await t.drop()
  }
})

test('checkout takes HEAD without uncommitted edits', async () => {
  const c = await repo()
  const t = await temp()
  try {
    await writeFile(join(c.dir, 'me/about.en.md'), 'draft\n')
    const s = await Store.open(await checkout(c.dir, join(t.dir, 'head')))
    assert.equal(s.me().about.en, 'About Ada.\n')
  } finally {
    await c.drop()
    await t.drop()
  }
})

test('head calls back on start and on every new commit', async () => {
  const c = await repo()
  let n = 0
  const stop = head(c.dir, () => n++, quiet, 50)
  try {
    await until(() => n === 1)
    await writeFile(join(c.dir, 'me/about.en.md'), 'new\n')
    await new Promise((r) => setTimeout(r, 200))
    assert.equal(n, 1)
    await sh(c.dir, 'commit', '-qam', 'next')
    await until(() => n === 2)
  } finally {
    stop()
    await c.drop()
  }
})
