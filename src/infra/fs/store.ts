import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { Fault } from '../../core/fault.ts'
import type { Me } from '../../core/me.ts'
import type { Store as Port } from '../../core/port.ts'
import type { Assets, Project } from '../../core/project.ts'
import type { Protocol } from '../../core/protocol.ts'
import type { Lang, Text } from '../../core/text.ts'
import { schema } from './schema.ts'

type Snap = { me: Me; projects: Project[]; featured: string[]; protocols: Protocol[]; files: Map<string, string> }

const IMAGES = ['svg', 'webp', 'png', 'jpg']
const LANGS: Lang[] = ['pt', 'en']
const SLUG = /^[a-z0-9][a-z0-9.-]*$/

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

  path(slug: string, key: string) {
    return this.#snap.files.get(`${slug}/${key}`)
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
  const projects: Project[] = []
  for (const slug of await list(join(root, 'projects'), true)) {
    if (!SLUG.test(slug)) throw new Fault('invalid', `projects/${slug}: folder name is not a slug`)
    const dir = join(root, 'projects', slug)
    const meta = await doc<Omit<Project, 'slug' | 'about' | 'assets'>>('project', join(dir, 'meta.json'))
    const a = await assets(join(dir, 'assets'))
    if (a.icon) files.set(`${slug}/icon`, join(dir, 'assets', a.icon))
    if (a.cover) files.set(`${slug}/cover`, join(dir, 'assets', a.cover))
    for (const s of a.shots) files.set(`${slug}/shots/${s}`, join(dir, 'assets', 'shots', s))
    projects.push({ slug, ...meta, about: await about(dir), assets: a })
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

  return { me, projects, featured, protocols, files }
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
