import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { Client } from '../../core/access.ts'

export type Keys = Map<string, Client>

type Entry = { hash?: unknown; private?: unknown }

const BEARER = /^Bearer ([A-Za-z0-9_-]{16,256})$/
const HASH = /^[a-f0-9]{64}$/

const who = new WeakMap<FastifyRequest, Client>()

export const hash = (token: string) => createHash('sha256').update(token).digest('hex')

export const client = (req: FastifyRequest) => who.get(req)!

export async function keys(file: string): Promise<Keys> {
  const raw = JSON.parse(await readFile(file, 'utf8')) as Record<string, Entry>
  return new Map(
    Object.entries(raw).map(([name, e]) => {
      if (typeof e.hash !== 'string' || !HASH.test(e.hash)) throw new Error(`${file}: ${name} needs a sha256 hex hash`)
      return [e.hash, { name, private: e.private === true }]
    }),
  )
}

export const guard = (k: Keys) => async (req: FastifyRequest, reply: FastifyReply) => {
  const m = BEARER.exec(req.headers.authorization ?? '')
  const c = m ? k.get(hash(m[1]!)) : undefined
  if (!c) return reply.code(401).send({ error: 'unauthorized' })
  who.set(req, c)
}
