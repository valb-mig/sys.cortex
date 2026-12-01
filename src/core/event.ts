export type Kind = 'read' | 'changed' | 'published' | 'live'

export type Event = { id: string; type: Kind; subject: string[]; client?: string; time: string; data?: unknown }

export const event = (type: Kind, subject: string[], client?: string): Event => ({
  id: crypto.randomUUID(),
  type,
  subject,
  ...(client ? { client } : {}),
  time: new Date().toISOString(),
})

export const token = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]/g, '_')

export const topic = (e: Event) => ['cortex', e.type, ...e.subject.map(token)].join('.')

export function match(filter: string, t: string) {
  const f = filter.split('.')
  const s = t.split('.')
  for (const [i, p] of f.entries()) {
    if (p === '>') return s.length > i
    if (s[i] === undefined || (p !== '*' && p !== s[i])) return false
  }
  return f.length === s.length
}
