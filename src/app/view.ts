import type { Assets, Project } from '../core/project.ts'

export type Url = (slug: string, key: string, name: string) => string

export const assets = ({ icon, cover, shots }: Assets) => [
  ...(icon ? [{ key: 'icon', name: icon }] : []),
  ...(cover ? [{ key: 'cover', name: cover }] : []),
  ...shots.map((s) => ({ key: `shots/${s}`, name: `shots/${s}` })),
]

export const view = (p: Project, url: Url) => {
  const { icon, cover, shots } = p.assets
  return {
    ...p,
    assets: {
      icon: icon && url(p.slug, 'icon', icon),
      cover: cover && url(p.slug, 'cover', cover),
      shots: shots.map((s) => url(p.slug, `shots/${s}`, `shots/${s}`)),
    },
  }
}
