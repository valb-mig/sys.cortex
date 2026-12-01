import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const env = process.env
const DAY = 86_400_000_000_000
const CONF = join(homedir(), '.config', 'sys-cortex')

function need(k: string) {
  const v = env[k]
  if (!v) throw new Error(`${k} is required with CORTEX_PUBLIC_REPO`)
  return v
}

const slash = (s: string) => (s.endsWith('/') ? s : `${s}/`)

export const HOST = '127.0.0.1'
export const PORT = Number(env.CORTEX_PORT || 7340)
export const DATA = env.CORTEX_DATA || join(homedir(), 'data.cortex')
export const STATE = env.CORTEX_STATE || join(homedir(), '.local', 'state', 'sys-cortex')
export const CLIENTS = env.CORTEX_CLIENTS || join(CONF, 'clients.json')
export const NATS = {
  url: env.CORTEX_NATS || 'nats://127.0.0.1:4222',
  user: env.CORTEX_NATS_USER,
  pass: env.CORTEX_NATS_PASS,
  stream: 'CORTEX',
  age: 30 * DAY,
}

const key = env.CORTEX_PUBLIC_KEY || join(CONF, 'public.key')

export const PUBLIC = env.CORTEX_PUBLIC_REPO
  ? {
      repo: env.CORTEX_PUBLIC_REPO,
      url: slash(need('CORTEX_PUBLIC_URL')),
      key,
      hosts: join(dirname(key), 'known_hosts'),
      dir: join(STATE, 'public'),
      head: join(STATE, 'head'),
    }
  : undefined
