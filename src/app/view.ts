import type { Assets, Project } from '../core/project.ts'
import { id, type Repo } from '../core/repo.ts'

export type Url = (at: string, key: string, name: string) => string

export const assets = ({ icon, cover, shots }: Assets) => [
  ...(icon ? [{ key: 'icon', name: icon }] : []),
  ...(cover ? [{ key: 'cover', name: cover }] : []),
  ...shots.map((s) => ({ key: `shots/${s}`, name: `shots/${s}` })),
]

const urls = (at: string, { icon, cover, shots }: Assets, url: Url) => ({
  icon: icon && url(at, 'icon', icon),
  cover: cover && url(at, 'cover', cover),
  shots: shots.map((s) => url(at, `shots/${s}`, `shots/${s}`)),
})

export const repo = (r: Repo, url: Url) => ({ ...r, assets: urls(`repos/${id(r)}`, r.assets, url) })

export const view = (p: Project, url: Url) => ({
  ...p,
  repos: p.repos.map((r) => repo(r, url)),
  assets: urls(`projects/${p.slug}`, p.assets, url),
})
