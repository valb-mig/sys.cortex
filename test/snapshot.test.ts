import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { snapshot } from '../src/app/snapshot.ts'
import type { Blob } from '../src/core/tree.ts'
import { Store } from '../src/infra/fs/store.ts'
import { DATA } from './kit.ts'

const BASE = 'https://cortex.test/'

const text = (b: Blob | undefined) => (b && 'text' in b ? b.text : '')

test('holds only public data, with absolute asset urls', async () => {
  const t = snapshot(await Store.open(DATA), BASE)
  assert.deepEqual([...t.keys()].sort(), [
    '.nojekyll',
    'README.md',
    'featured.json',
    'me.json',
    'projects.json',
    'projects/alpha.json',
    'projects/alpha/icon.svg',
    'projects/alpha/shots/01-home.png',
    'projects/alpha/shots/02-list.webp',
    'repos.json',
    'repos/ada-tool/icon.svg',
  ])
  for (const [k, b] of t) assert.ok(!k.includes('beta') && !text(b).includes('beta'), k)
  for (const [k, b] of t) assert.ok(!k.includes('secret') && !text(b).includes('secret'), k)
  assert.deepEqual(JSON.parse(text(t.get('repos.json'))).map((r: { name: string }) => r.name).sort(), ['ada-tool', 'alpha-web'])
  assert.equal(JSON.parse(text(t.get('repos.json'))).find((r: { name: string }) => r.name === 'ada-tool').assets.icon, `${BASE}repos/ada-tool/icon.svg`)

  const json = (k: string) => JSON.parse(text(t.get(k)))
  assert.equal(json('me.json').name, 'Ada')
  assert.deepEqual(json('featured.json').map((p: { slug: string }) => p.slug), ['alpha'])
  assert.deepEqual(json('projects.json'), [json('projects/alpha.json')])
  assert.deepEqual(json('projects/alpha.json').assets, {
    icon: `${BASE}projects/alpha/icon.svg`,
    shots: [`${BASE}projects/alpha/shots/01-home.png`, `${BASE}projects/alpha/shots/02-list.webp`],
  })
  assert.deepEqual(t.get('projects/alpha/icon.svg'), { file: join(DATA, 'projects/alpha/assets/icon.svg') })
})

test('carries the logo when given', async () => {
  const logo = { dark: join(DATA, 'projects/alpha/assets/icon.svg'), light: join(DATA, 'projects/alpha/assets/icon.png') }
  const t = snapshot(await Store.open(DATA), BASE, logo)
  assert.deepEqual(t.get('logo.svg'), { file: logo.dark })
  assert.deepEqual(t.get('logo-light.svg'), { file: logo.light })
  assert.match(text(t.get('README.md')), /^<p align="center">[\s\S]*<img src="logo.svg"[\s\S]*# Public copy/)
  assert.doesNotMatch(text(snapshot(await Store.open(DATA), BASE).get('README.md')), /logo/)
})
