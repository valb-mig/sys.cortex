import { Fault } from './fault.ts'

export type State = 'playing' | 'paused' | 'stopped'

export type Music = {
  state: State
  title: string
  artist?: string
  album?: string
  cover?: string
  url?: string
  ms?: number
  pos?: number
  at: string
}

const STATES = ['playing', 'paused', 'stopped']
const COVER = /^https:\/\/(i\.ytimg\.com|[a-z0-9-]+\.googleusercontent\.com)\/[^\s"'<>]*$/
const LINK = /^https:\/\/music\.youtube\.com\/watch\?v=[\w-]{11}$/
const DAY = 86_400_000

const bad = (k: string): never => {
  throw new Fault('invalid', `music.${k}`)
}

const str = (v: unknown, k: string, max: number, re?: RegExp) => {
  if (v === undefined) return undefined
  if (typeof v !== 'string' || !v.length || v.length > max || (re && !re.test(v))) return bad(k)
  return v
}

const int = (v: unknown, k: string) => {
  if (v === undefined) return undefined
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > DAY) return bad(k)
  return v
}

export function music(v: unknown, at: string): Music {
  if (!v || typeof v !== 'object') return bad('data')
  const d = v as Record<string, unknown>
  if (!STATES.includes(d.state as string)) bad('state')
  const m = {
    state: d.state as State,
    title: str(d.title, 'title', 200) ?? bad('title'),
    artist: str(d.artist, 'artist', 200),
    album: str(d.album, 'album', 200),
    cover: str(d.cover, 'cover', 500, COVER),
    url: str(d.url, 'url', 100, LINK),
    ms: int(d.ms, 'ms'),
    pos: int(d.pos, 'pos'),
    at,
  }
  return Object.fromEntries(Object.entries(m).filter(([, x]) => x !== undefined)) as Music
}

export const same = (a: Music | undefined, b: Music) =>
  !!a && a.state === b.state && a.title === b.title && a.artist === b.artist && a.url === b.url
