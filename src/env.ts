import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const env = process.env
const DAY = 86_400_000_000_000
const CONF = join(homedir(), '.config', 'sys-cortex')

function need(k: string, by: string) {
  const v = env[k]
  if (!v) throw new Error(`${k} is required with ${by}`)
  return v
}

function hook(url: string) {
  if (!/^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)[:/])/.test(url)) throw new Error('CORTEX_LIVE_URL must be https, or http on localhost')
  return url.replace(/\/+$/, '')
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
      url: slash(need('CORTEX_PUBLIC_URL', 'CORTEX_PUBLIC_REPO')),
      key,
      hosts: join(dirname(key), 'known_hosts'),
      dir: join(STATE, 'public'),
      head: join(STATE, 'head'),
    }
  : undefined

export const GITHUB = {
  orgs: (env.CORTEX_GITHUB_ORGS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  token: env.CORTEX_GH_TOKEN,
}

export const LIVE = env.CORTEX_LIVE_URL
  ? { url: hook(env.CORTEX_LIVE_URL), token: need('CORTEX_LIVE_TOKEN', 'CORTEX_LIVE_URL') }
  : undefined
