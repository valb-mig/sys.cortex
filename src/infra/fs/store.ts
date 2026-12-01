import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { Fault } from '../../core/fault.ts'
import type { Me } from '../../core/me.ts'
import type { Store as Port } from '../../core/port.ts'
import type { Assets, Project } from '../../core/project.ts'
import type { Protocol } from '../../core/protocol.ts'
import { id, MARKS, type Github, type Repo } from '../../core/repo.ts'
import type { Lang, Text } from '../../core/text.ts'
import { schema } from './schema.ts'

type Snap = { me: Me; projects: Project[]; featured: string[]; protocols: Protocol[]; repos: Repo[]; files: Map<string, string> }

type Meta = Omit<Project, 'slug' | 'about' | 'assets' | 'repos'> & { repos?: string[]; orgs?: Record<string, string[]> }

const IMAGES = ['svg', 'webp', 'png', 'jpg']
const LANGS: Lang[] = ['pt', 'en']
const SLUG = /^[a-z0-9][a-z0-9.-]*$/
const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]*$/
const VISIBILITY = ['public', 'private'] as const

const list = async (dir: string, dirs: boolean) =>
  (await readdir(dir, { withFileTypes: true }).catch(() => []))
    .filter((d) => (dirs ? d.isDirectory() : d.isFile()) && !d.name.startsWith('.'))
    .map((d) => d.name)
    .sort()

const text = (file: string) => readFile(file, 'utf8').catch(() => undefined)

const pick = (names: string[], base: string) => IMAGES.map((e) => `${base}.${e}`).find((n) => names.includes(n))

const image = (name: string) => IMAGES.some((e) => name.endsWith(`.${e}`))

export class Store implements Port {
  #root: string
  #snap: Snap

  private constructor(root: string, snap: Snap) {
    this.#root = root
    this.#snap = snap
  }

  static async open(root: string) {
    return new Store(root, await load(root))
  }

  async reload() {
    this.#snap = await load(this.#root)
  }

  me() {
    return this.#snap.me
  }

  projects() {
    return this.#snap.projects
  }

  featured() {
    return this.#snap.featured
  }

  protocols() {
    return this.#snap.protocols
  }

  repos() {
    return this.#snap.repos
  }

  path(at: string, key: string) {
    return this.#snap.files.get(`${at}/${key}`)
  }
}

async function load(root: string): Promise<Snap> {
  const check = await schema(join(root, 'schema'))
  const doc = async <T>(name: string, file: string): Promise<T> => {
    const at = relative(root, file)
    let raw: Record<string, unknown>
    try {
      raw = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
    } catch (e) {
      throw new Fault('invalid', `${at}: ${(e as Error).message}`)
    }
    check(name, raw, at)
    delete raw.$schema
    return raw as T
  }

  await doc('cortex', join(root, 'cortex.json'))
  const me: Me = { ...(await doc<Omit<Me, 'about'>>('me', join(root, 'me', 'meta.json'))), about: await about(join(root, 'me')) }

  const files = new Map<string, string>()
  const keep = (at: string, dir: string, a: Assets) => {
    if (a.icon) files.set(`${at}/icon`, join(dir, a.icon))
    if (a.cover) files.set(`${at}/cover`, join(dir, a.cover))
    for (const s of a.shots) files.set(`${at}/shots/${s}`, join(dir, 'shots', s))
  }

  const repos: Repo[] = []
  const repo = async (dir: string, name: string, visibility: Repo['visibility'], org?: string) => {
    const at = relative(root, dir)
    if (!NAME.test(name)) throw new Fault('invalid', `${at}: folder name is not a repo name`)
    const meta = (await text(join(dir, 'meta.json'))) === undefined ? {} : await doc<{ stack?: string[] }>('repo', join(dir, 'meta.json'))
    const gen = join(dir, 'gen', 'github.json')
    const github = (await text(gen)) === undefined ? undefined : await doc<Github>('github', gen)
    const a = await assets(join(dir, 'assets'))
    const r: Repo = { name, ...(org ? { org } : {}), visibility, ...meta, ...(github ? { github } : {}), assets: a }
    keep(`repos/${id(r)}`, join(dir, 'assets'), a)
    repos.push(r)
  }
  for (const visibility of VISIBILITY) {
    const top = join(root, 'repos', visibility)
    for (const a of await list(top, true)) {
      const dir = join(top, a)
      const inside = [...(await list(dir, false)), ...(await list(dir, true))]
      if (inside.some((n) => MARKS.includes(n))) {
        await repo(dir, a, visibility)
        continue
      }
      if (!LOGIN.test(a)) throw new Fault('invalid', `repos/${visibility}/${a}: folder name is not an org`)
      for (const b of await list(dir, true)) await repo(join(dir, b), b, visibility, a)
    }
  }
  const byId = new Map<string, Repo>()
  for (const r of repos) {
    if (byId.has(id(r))) throw new Fault('invalid', `repos: ${id(r)} is both public and private`)
    byId.set(id(r), r)
  }

  const projects: Project[] = []
  for (const slug of await list(join(root, 'projects'), true)) {
    if (!SLUG.test(slug)) throw new Fault('invalid', `projects/${slug}: folder name is not a slug`)
    const dir = join(root, 'projects', slug)
    const { repos: own = [], orgs = {}, ...meta } = await doc<Meta>('project', join(dir, 'meta.json'))
    const refs = [...own, ...Object.entries(orgs).flatMap(([o, names]) => names.map((n) => `${o}/${n}`))]
    const lost = refs.filter((r) => !byId.has(r))
    if (lost.length) throw new Fault('invalid', `projects/${slug}/meta.json: unknown repo ${lost.join(', ')}`)
    const a = await assets(join(dir, 'assets'))
    keep(`projects/${slug}`, join(dir, 'assets'), a)
    projects.push({ slug, ...meta, repos: refs.map((r) => byId.get(r)!), about: await about(dir), assets: a })
  }

  const top = join(root, 'projects', 'featured.json')
  const featured = (await text(top)) === undefined ? [] : (await doc<{ items: string[] }>('list', top)).items
  const slugs = new Set(projects.map((p) => p.slug))
  const lost = featured.filter((s) => !slugs.has(s))
  if (lost.length) throw new Fault('invalid', `projects/featured.json: unknown ${lost.join(', ')}`)

  const protocols: Protocol[] = []
  const base = join(root, 'development', 'protocol')
  for (const name of await list(base, true)) {
    const dir = join(base, name)
    const meta = await doc<Omit<Protocol, 'topics' | 'stack'>>('protocol', join(dir, 'meta.json'))
    if (meta.name !== name) throw new Fault('invalid', `development/protocol/${name}: name is ${meta.name}`)
    protocols.push({ ...meta, topics: await md(dir), stack: await md(join(dir, 'stack')) })
  }

  return { me, projects, featured, protocols, repos, files }
}

async function about(dir: string) {
  const out: Partial<Text> = {}
  for (const l of LANGS) {
    const t = await text(join(dir, `about.${l}.md`))
    if (t !== undefined) out[l] = t
  }
  return out
}

async function assets(dir: string): Promise<Assets> {
  const names = await list(dir, false)
  return {
    icon: pick(names, 'icon'),
    cover: pick(names, 'cover'),
    shots: (await list(join(dir, 'shots'), false)).filter(image),
  }
}

async function md(dir: string) {
  const names = (await list(dir, false)).filter((f) => f.endsWith('.md'))
  return Object.fromEntries(await Promise.all(names.map(async (f) => [f.slice(0, -3), await readFile(join(dir, f), 'utf8')] as const)))
}
