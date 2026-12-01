import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Reader } from '../../app/reader.ts'
import { repo, view, type Url } from '../../app/view.ts'
import type { Project } from '../../core/project.ts'
import type { Protocol } from '../../core/protocol.ts'
import { client } from './auth.ts'

const ID = { type: 'string', pattern: '^[a-z0-9][a-z0-9.-]{0,63}$' }
const FILE = { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$' }
const TYPES: Record<string, string> = { '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' }

type Slug = { Params: { slug: string } }
type Rest = { Params: { '*': string } }
type Shot = { Params: { slug: string; file: string } }
type Name = { Params: { name: string } }
type Topic = { Params: { name: string; topic: string } }
type Stack = { Params: { name: string; id: string } }

const params = (p: Record<string, object>) => ({
  schema: { params: { type: 'object', properties: p, required: Object.keys(p), additionalProperties: false } },
})

const url: Url = (at, key) => `/${at}/${key}`

const project = (p: Project) => view(p, url)

const summary = ({ topics, stack, ...p }: Protocol) => ({ ...p, topics: Object.keys(topics), stack: Object.keys(stack) })

const file = async (reply: FastifyReply, path: string) =>
  reply
    .type(TYPES[extname(path)] ?? 'application/octet-stream')
    .header('cache-control', 'private, max-age=300')
    .send(await readFile(path))

const md = (reply: FastifyReply, text: string) => reply.type('text/markdown; charset=utf-8').send(text)

export function routes(app: FastifyInstance, r: Reader) {
  app.get('/me', (req) => r.me(client(req)))
  app.get('/projects', (req) => r.projects(client(req)).map(project))
  app.get('/projects/featured', (req) => r.featured(client(req)).map(project))
  app.get<Slug>('/projects/:slug', params({ slug: ID }), (req) => project(r.project(client(req), req.params.slug)))
  app.get<Slug>('/projects/:slug/icon', params({ slug: ID }), (req, reply) => file(reply, r.asset(client(req), req.params.slug, 'icon')))
  app.get<Slug>('/projects/:slug/cover', params({ slug: ID }), (req, reply) => file(reply, r.asset(client(req), req.params.slug, 'cover')))
  app.get<Shot>('/projects/:slug/shots/:file', params({ slug: ID, file: FILE }), (req, reply) =>
    file(reply, r.asset(client(req), req.params.slug, 'shots', req.params.file)),
  )
  app.get('/repos', (req) => r.repos(client(req)).map((x) => repo(x, url)))
  app.get<Rest>('/repos/*', (req, reply) => file(reply, r.file(client(req), req.params['*'])))
  app.get<Name>('/live/:name', params({ name: ID }), (req) => r.live(client(req), req.params.name))
  app.get('/protocols', (req) => r.protocols(client(req)).map(summary))
  app.get<Name>('/protocols/:name', params({ name: ID }), (req) => r.protocol(client(req), req.params.name))
  app.get<Topic>('/protocols/:name/:topic', params({ name: ID, topic: ID }), (req, reply) =>
    md(reply, r.topic(client(req), req.params.name, req.params.topic)),
  )
  app.get<Stack>('/protocols/:name/stack/:id', params({ name: ID, id: ID }), (req, reply) =>
    md(reply, r.stack(client(req), req.params.name, req.params.id)),
  )
}
