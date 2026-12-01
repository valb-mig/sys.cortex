import type { Client } from '../core/access.ts'
import type { Store } from '../core/port.ts'
import { id } from '../core/repo.ts'
import type { Tree } from '../core/tree.ts'
import { featured, open, repos } from './scope.ts'
import { assets, repo, view, type Url } from './view.ts'

const PUBLIC: Client = { name: 'public', private: false }

const json = (v: unknown) => ({ text: `${JSON.stringify(v, null, 2)}\n` })

export type Logo = { dark: string; light: string }

const brand = `<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo-light.svg">
    <img src="logo.svg" width="128" height="128" alt="cortex">
  </picture>
</p>

`

const readme = (base: string, logo: boolean) => `${logo ? brand : ''}# Public copy

Public data, written by sys.cortex from data.cortex. Every publish replaces this branch with a single commit, so do not edit it by hand.

Base URL: ${base}

| File | Contents |
|---|---|
| \`me.json\` | Profile, links, stack and about |
| \`projects.json\` | Public projects |
| \`featured.json\` | Featured projects, in order |
| \`repos.json\` | Public repos, with GitHub data |
| \`projects/<slug>.json\` | One project |
| \`projects/<slug>/…\` | Icon, cover and shots |
| \`repos/<repo>/…\`, \`repos/<org>/<repo>/…\` | Repo images |
`

export function snapshot(store: Store, base: string, logo?: Logo): Tree {
  const url: Url = (at, _, name) => `${base}${at}/${name}`
  const list = open(store, PUBLIC)
  const tree: Tree = new Map([
    ['.nojekyll', { text: '' }],
    ['README.md', { text: readme(base, !!logo) }],
    ['me.json', json(store.me())],
    ['projects.json', json(list.map((p) => view(p, url)))],
    ['featured.json', json(featured(store, PUBLIC).map((p) => view(p, url)))],
    ['repos.json', json(repos(store, PUBLIC).map((r) => repo(r, url)))],
  ])
  if (logo) {
    tree.set('logo.svg', { file: logo.dark })
    tree.set('logo-light.svg', { file: logo.light })
  }
  for (const p of list) {
    tree.set(`projects/${p.slug}.json`, json(view(p, url)))
    for (const a of assets(p.assets)) {
      const file = store.path(`projects/${p.slug}`, a.key)
      if (file) tree.set(`projects/${p.slug}/${a.name}`, { file })
    }
  }
  for (const r of repos(store, PUBLIC)) {
    for (const a of assets(r.assets)) {
      const file = store.path(`repos/${id(r)}`, a.key)
      if (file) tree.set(`repos/${id(r)}/${a.name}`, { file })
    }
  }
  return tree
}
