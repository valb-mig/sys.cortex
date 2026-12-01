import { homedir } from 'node:os'
import { join } from 'node:path'

const env = process.env
const DAY = 86_400_000_000_000

export const HOST = '127.0.0.1'
export const PORT = Number(env.CORTEX_PORT || 7340)
export const DATA = env.CORTEX_DATA || join(homedir(), 'data.cortex')
export const CLIENTS = env.CORTEX_CLIENTS || join(homedir(), '.config', 'sys-cortex', 'clients.json')
export const NATS = {
  url: env.CORTEX_NATS || 'nats://127.0.0.1:4222',
  user: env.CORTEX_NATS_USER,
  pass: env.CORTEX_NATS_PASS,
  stream: 'CORTEX',
  age: 30 * DAY,
}
