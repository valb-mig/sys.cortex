import { basename } from 'node:path'
import { event } from '../core/event.ts'
import type { Bus, Store } from '../core/port.ts'
import { MARKS } from '../core/repo.ts'

export const subject = (path: string): string[] => {
  const [head = '', a, b, c] = path.split('/')
  if (head === 'projects' && a) return ['projects', a.replace(/\.json$/, '')]
  if (head === 'development' && a === 'protocol' && b) return ['protocols', b]
  if (head === 'repos' && b) return c && !MARKS.includes(c) ? ['repos', b, c] : ['repos', b]
  return [head.replace(/\.json$/, '')]
}

export const sync = (store: Store, bus: Bus, fail: (e: unknown) => void) => async (paths: string[]) => {
  const real = paths.filter((p) => !basename(p).startsWith('.'))
  if (!real.length) return
  try {
    await store.reload()
  } catch (e) {
    return fail(e)
  }
  const seen = new Map(real.map((p) => subject(p)).map((s) => [s.join('/'), s]))
  for (const s of seen.values()) bus.publish(event('changed', s)).catch(fail)
}
