import type { Client } from '../core/access.ts'
import type { Store } from '../core/port.ts'
import type { Tree } from '../core/tree.ts'
import { featured, open } from './scope.ts'
import { assets, view, type Url } from './view.ts'

const PUBLIC: Client = { name: 'public', private: false }

const json = (v: unknown) => ({ text: `${JSON.stringify(v, null, 2)}\n` })

const readme = (base: string) => `# Public copy

Public data, written by sys.cortex from data.cortex. Every publish replaces this branch with a single commit, so do not edit it by hand.

Base URL: ${base}

| File | Contents |
|---|---|
| \`me.json\` | Profile, links, stack and about |
| \`projects.json\` | Public projects |
| \`featured.json\` | Featured projects, in order |
| \`projects/<slug>.json\` | One project |
| \`projects/<slug>/…\` | Icon, cover and shots |
`

export function snapshot(store: Store, base: string): Tree {
  const url: Url = (slug, _, name) => `${base}projects/${slug}/${name}`
  const list = open(store, PUBLIC)
  const tree: Tree = new Map([
    ['.nojekyll', { text: '' }],
    ['README.md', { text: readme(base) }],
    ['me.json', json(store.me())],
    ['projects.json', json(list.map((p) => view(p, url)))],
    ['featured.json', json(featured(store, PUBLIC).map((p) => view(p, url)))],
  ])
  for (const p of list) {
    tree.set(`projects/${p.slug}.json`, json(view(p, url)))
    for (const a of assets(p.assets)) {
      const file = store.path(p.slug, a.key)
      if (file) tree.set(`projects/${p.slug}/${a.name}`, { file })
    }
  }
  return tree
}
