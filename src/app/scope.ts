import { visible, type Client } from '../core/access.ts'
import type { Store } from '../core/port.ts'

export const open = (s: Store, c: Client) => s.projects().filter((p) => visible(c, p.visibility))

export const featured = (s: Store, c: Client) => {
  const by = new Map(open(s, c).map((p) => [p.slug, p]))
  return s.featured().flatMap((slug) => by.get(slug) ?? [])
}
