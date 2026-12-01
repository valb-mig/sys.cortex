export type Kind = 'read' | 'changed' | 'published'

export type Event = { id: string; type: Kind; subject: string[]; client?: string; time: string }

export const event = (type: Kind, subject: string[], client?: string): Event => ({
  id: crypto.randomUUID(),
  type,
  subject,
  ...(client ? { client } : {}),
  time: new Date().toISOString(),
})

const token = (s: string) => s.toLowerCase().replace(/[^a-z0-9-]/g, '_')

export const topic = (e: Event) => ['cortex', e.type, ...e.subject.map(token)].join('.')
