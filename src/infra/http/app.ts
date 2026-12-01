import Fastify from 'fastify'
import type { Reader } from '../../app/reader.ts'
import { Fault, type Code } from '../../core/fault.ts'
import { guard, type Keys } from './auth.ts'
import { routes } from './routes.ts'

const CODES: Record<Code, number> = { not_found: 404, invalid: 400 }

export function build(r: Reader, k: Keys, fail: (e: unknown) => void) {
  const app = Fastify({ logger: false })

  app.addHook('onRequest', guard(k))
  app.addHook('onSend', async (_, reply, payload) => {
    reply.header('x-content-type-options', 'nosniff')
    reply.header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'")
    return payload
  })

  app.setErrorHandler((err, _, reply) => {
    if (err instanceof Fault) return reply.code(CODES[err.code]).send({ error: err.code })
    const e = err as { validation?: unknown; statusCode?: number }
    if (e.validation || (e.statusCode && e.statusCode < 500)) return reply.code(e.statusCode ?? 400).send({ error: 'invalid' })
    fail(err)
    return reply.code(500).send({ error: 'internal' })
  })
  app.setNotFoundHandler((_, reply) => reply.code(404).send({ error: 'not_found' }))

  routes(app, r)
  return app
}
