import assert from 'node:assert/strict'
import { readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { Fault } from '../src/core/fault.ts'
import { Store } from '../src/infra/fs/store.ts'
import { copy, DATA } from './kit.ts'

const edit = async (file: string, f: (d: Record<string, unknown>) => void) => {
  const d = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
  f(d)
  await writeFile(file, JSON.stringify(d))
}

test('loads every domain without $schema', async () => {
  const s = await Store.open(DATA)
  assert.equal(s.me().name, 'Ada')
  assert.deepEqual(s.me().about, { pt: 'Sobre a Ada.\n', en: 'About Ada.\n' })
  assert.equal('$schema' in s.me(), false)
  assert.deepEqual(s.projects().map((p) => p.slug), ['alpha', 'beta'])
  assert.deepEqual(s.featured(), ['beta', 'alpha'])
  const [code] = s.protocols()
  assert.equal(code?.name, 'code')
  assert.deepEqual(code?.topics, { naming: '# Naming\n' })
  assert.deepEqual(code?.stack, { php: '# PHP\n' })
})

test('resolves images by priority and orders shots', async () => {
  const s = await Store.open(DATA)
  const alpha = s.projects().find((p) => p.slug === 'alpha')!
  assert.deepEqual(alpha.assets, { icon: 'icon.svg', cover: undefined, shots: ['01-home.png', '02-list.webp'] })
  assert.equal(s.path('alpha', 'icon'), join(DATA, 'projects/alpha/assets/icon.svg'))
  assert.equal(s.path('alpha', 'shots/02-list.webp'), join(DATA, 'projects/alpha/assets/shots/02-list.webp'))
  assert.equal(s.path('alpha', 'cover'), undefined)
  assert.equal(s.path('alpha', 'shots/notes.txt'), undefined)
})

test('refuses a file outside its schema', async () => {
  const c = await copy()
  try {
    await edit(join(c.dir, 'projects/alpha/meta.json'), (d) => {
      d.tagline = { pt: 'só pt' }
    })
    await assert.rejects(Store.open(c.dir), (e: Fault) => e.code === 'invalid' && e.message.includes('projects/alpha/meta.json'))
  } finally {
    await c.drop()
  }
})

test('refuses a featured slug that does not exist', async () => {
  const c = await copy()
  try {
    await edit(join(c.dir, 'projects/featured.json'), (d) => {
      d.items = ['alpha', 'ghost']
    })
    await assert.rejects(Store.open(c.dir), /unknown ghost/)
  } finally {
    await c.drop()
  }
})

test('keeps the last good snapshot when a reload fails', async () => {
  const c = await copy()
  try {
    const s = await Store.open(c.dir)
    await writeFile(join(c.dir, 'me/meta.json'), '{ broken')
    await assert.rejects(s.reload(), /me\/meta.json/)
    assert.equal(s.me().name, 'Ada')
  } finally {
    await c.drop()
  }
})

test('ignores symlinks, so no file outside the folder can leak', async () => {
  const c = await copy()
  try {
    await symlink('/etc/hostname', join(c.dir, 'projects/alpha/assets/cover.png'))
    await symlink(join(c.dir, 'projects/alpha'), join(c.dir, 'projects/gamma'))
    const s = await Store.open(c.dir)
    assert.deepEqual(s.projects().map((p) => p.slug), ['alpha', 'beta'])
    assert.equal(s.path('alpha', 'cover'), undefined)
  } finally {
    await c.drop()
  }
})
