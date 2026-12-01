import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { Reader } from '../src/app/reader.ts'
import { Memory } from '../src/infra/bus/memory.ts'
import { Store } from '../src/infra/fs/store.ts'
import { build } from '../src/infra/http/app.ts'
import { hash, keys } from '../src/infra/http/auth.ts'
import { DATA, FULL, OPEN, quiet } from './kit.ts'

const SITE = 'site-token-0123456789'
const ME = 'me-token-0123456789ab'

const setup = async () => {
  const bus = new Memory()
  const k = new Map([
    [hash(SITE), OPEN],
    [hash(ME), FULL],
  ])
  const live = (key: string) => (key === 'music' ? { state: 'playing', title: 'Song', at: '2026-12-01T12:00:00.000Z' } : undefined)
  const app = build(new Reader(await Store.open(DATA), bus, quiet, live), k, quiet)
  const get = (url: string, token?: string) => app.inject({ url, headers: token ? { authorization: `Bearer ${token}` } : {} })
  return { app, bus, get }
}

test('refuses requests without a known token, before routing', async () => {
  const { get } = await setup()
  assert.equal((await get('/me')).statusCode, 401)
  assert.equal((await get('/me', 'wrong-token-0123456789')).statusCode, 401)
  assert.equal((await get('/nowhere')).statusCode, 401)
  assert.equal((await get('/nowhere', SITE)).statusCode, 404)
})

test('serves projects with asset urls and hides private ones', async () => {
  const { get } = await setup()
  const list = (await get('/projects', SITE)).json()
  assert.deepEqual(list.map((p: { slug: string }) => p.slug), ['alpha'])
  assert.deepEqual(list[0].assets, { icon: '/projects/alpha/icon', shots: ['/projects/alpha/shots/01-home.png', '/projects/alpha/shots/02-list.webp'] })
  assert.equal((await get('/projects/beta', SITE)).statusCode, 404)
  assert.equal((await get('/projects/beta', ME)).statusCode, 200)
  assert.deepEqual((await get('/projects/featured', ME)).json().map((p: { slug: string }) => p.slug), ['beta', 'alpha'])
})

test('serves assets with their type and safe headers', async () => {
  const { get } = await setup()
  const icon = await get('/projects/alpha/icon', SITE)
  assert.equal(icon.statusCode, 200)
  assert.equal(icon.headers['content-type'], 'image/svg+xml')
  assert.equal(icon.headers['x-content-type-options'], 'nosniff')
  assert.match(String(icon.headers['content-security-policy']), /default-src 'none'/)
  assert.equal((await get('/projects/alpha/shots/02-list.webp', SITE)).headers['content-type'], 'image/webp')
  assert.equal((await get('/projects/alpha/cover', SITE)).statusCode, 404)
  assert.equal((await get('/projects/alpha/shots/notes.txt', SITE)).statusCode, 404)
})

test('serves public repos and their images, never private ones', async () => {
  const { get } = await setup()
  const list = (await get('/repos', SITE)).json()
  assert.deepEqual(list.map((r: { name: string }) => r.name).sort(), ['ada-tool', 'alpha-web'])
  assert.equal(list.find((r: { name: string }) => r.name === 'ada-tool').assets.icon, '/repos/ada-tool/icon')
  assert.equal((await get('/repos', ME)).json().length, 3)
  assert.equal((await get('/repos/ada-tool/icon', SITE)).headers['content-type'], 'image/svg+xml')
  assert.equal((await get('/repos/alpha.secret/icon', SITE)).statusCode, 404)
  assert.equal((await get('/repos/ada-tool/..%2F..%2Fprojects%2Fbeta%2Fmeta.json', SITE)).statusCode, 404)
})

test('rejects params outside the slug and file patterns', async () => {
  const { get } = await setup()
  assert.equal((await get('/projects/..%2Fbeta', SITE)).statusCode, 400)
  assert.equal((await get('/projects/alpha/shots/..%2F..%2Fmeta.json', SITE)).statusCode, 400)
  assert.equal((await get('/projects/Alpha', SITE)).statusCode, 400)
})

test('serves protocols as json and topics as markdown', async () => {
  const { get } = await setup()
  assert.deepEqual((await get('/protocols', SITE)).json(), [
    { name: 'code', summary: 'Code rules.', status: 'stable', applies: ['*'], topics: ['naming'], stack: ['php'] },
  ])
  const topic = await get('/protocols/code/naming', SITE)
  assert.equal(topic.headers['content-type'], 'text/markdown; charset=utf-8')
  assert.equal(topic.body, '# Naming\n')
  assert.equal((await get('/protocols/code/stack/php', SITE)).body, '# PHP\n')
  assert.equal((await get('/protocols/code/constructor', SITE)).statusCode, 404)
})

test('every served read reaches the bus with its client', async () => {
  const { get, bus } = await setup()
  await get('/projects/alpha', SITE)
  await get('/me', ME)
  await get('/me')
  assert.deepEqual(
    bus.seen.map((e) => [e.client, e.subject.join('/')]),
    [
      ['site', 'projects/alpha'],
      ['me', 'me'],
    ],
  )
})

test('loads clients from a file and refuses bad hashes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cortex-'))
  try {
    const file = join(dir, 'clients.json')
    await writeFile(file, JSON.stringify({ me: { hash: hash(ME), private: true }, site: { hash: hash(SITE) } }))
    assert.deepEqual(await keys(file), new Map([[hash(ME), FULL], [hash(SITE), OPEN]]))
    await writeFile(file, JSON.stringify({ site: { hash: 'plain-token' } }))
    await assert.rejects(keys(file), /site needs a sha256 hex hash/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('serves live state to any client and 404 when unknown', async () => {
  const { get, bus } = await setup()
  assert.deepEqual((await get('/live/music', SITE)).json(), { state: 'playing', title: 'Song', at: '2026-12-01T12:00:00.000Z' })
  assert.equal((await get('/live/weather', SITE)).statusCode, 404)
  assert.equal((await get('/live/music')).statusCode, 401)
  assert.deepEqual(bus.seen.map((e) => e.subject.join('/')), ['live/music', 'live/weather'])
})
