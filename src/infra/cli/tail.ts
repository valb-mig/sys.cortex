import { styleText } from 'node:util'
import { token, type Event, type Kind } from '../../core/event.ts'

type Paint = (style: Parameters<typeof styleText>[0], s: string) => string

const COLORS: Record<Kind, Parameters<typeof styleText>[0]> = {
  read: 'blue',
  changed: 'yellow',
  published: 'green',
  live: 'magenta',
}

export const plain: Paint = (_, s) => s

export function filter(args: string[]) {
  const parts = args.flatMap((a) => a.split('/')).filter(Boolean)
  if (!parts.length) return ['cortex.>']
  const base = ['cortex', ...parts.map(token)].join('.')
  return [base, `${base}.>`]
}

const brief = (d: unknown) => {
  if (!d || typeof d !== 'object') return ''
  const m = d as { state?: string; title?: string; artist?: string }
  if (m.title) return [m.state, m.title, m.artist].filter(Boolean).join(' · ')
  const s = JSON.stringify(d)
  return s.length > 80 ? `${s.slice(0, 79)}…` : s
}

export function line(e: Event, paint: Paint = plain) {
  return [
    paint('gray', new Date(e.time).toLocaleTimeString('pt-BR')),
    paint(COLORS[e.type] ?? 'white', e.type.padEnd(9)),
    e.subject.join('/').padEnd(18),
    paint('cyan', (e.client ?? '').padEnd(10)),
    brief(e.data),
  ]
    .join(' ')
    .trimEnd()
}
