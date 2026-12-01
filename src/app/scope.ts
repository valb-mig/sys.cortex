import { visible, type Client } from '../core/access.ts'
import type { Project } from '../core/project.ts'
import type { Store } from '../core/port.ts'

const trim = (c: Client, p: Project): Project => ({ ...p, repos: p.repos.filter((r) => visible(c, r.visibility)) })

export const open = (s: Store, c: Client) => s.projects().flatMap((p) => (visible(c, p.visibility) ? [trim(c, p)] : []))

export const repos = (s: Store, c: Client) => s.repos().filter((r) => visible(c, r.visibility))

export const featured = (s: Store, c: Client) => {
  const by = new Map(open(s, c).map((p) => [p.slug, p]))
  return s.featured().flatMap((slug) => by.get(slug) ?? [])
}
