import { mkdir, readdir, readFile, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Disk, Local, Step } from '../../app/collect.ts'
import { MARKS } from '../../core/repo.ts'

const VISIBILITY = ['public', 'private']

const dirs = async (dir: string) =>
  (await readdir(dir, { withFileTypes: true }).catch(() => []))
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .map((d) => d.name)

const names = async (dir: string) => (await readdir(dir).catch(() => [])).filter((n) => !n.startsWith('.'))

const prune = async (dir: string, stop: string) => {
  for (let d = dir; d.startsWith(stop) && d !== stop; d = dirname(d)) {
    if ((await readdir(d).catch(() => ['x'])).length) return
    await rmdir(d)
  }
}

const json = (at: string, v: unknown) =>
  `${JSON.stringify({ $schema: `${'../'.repeat(at.split('/').length + 2)}schema/github.json`, ...(v as object) }, null, 2)}\n`

export class Gen implements Disk {
  #root: string
  #repos: string

  constructor(root: string) {
    this.#root = root
    this.#repos = join(root, 'repos')
  }

  async projects() {
    const out = []
    for (const slug of await dirs(join(this.#root, 'projects'))) {
      const at = `projects/${slug}/meta.json`
      const text = await readFile(join(this.#root, at), 'utf8').catch(() => undefined)
      if (text !== undefined) out.push({ at, text })
    }
    return out
  }

  async put(at: string, text: string) {
    await writeFile(join(this.#root, at), text)
  }

  async scan(): Promise<Local[]> {
    const out: Local[] = []
    const take = async (at: string) => {
      const raw = await readFile(join(this.#repos, at, 'gen', 'github.json'), 'utf8').catch(() => undefined)
      out.push({ at, ...(raw ? { github: (JSON.parse(raw) as { id: string }).id } : {}) })
    }
    for (const v of VISIBILITY) {
      for (const a of await dirs(join(this.#repos, v))) {
        if ((await names(join(this.#repos, v, a))).some((n) => MARKS.includes(n))) await take(`${v}/${a}`)
        else for (const b of await dirs(join(this.#repos, v, a))) await take(`${v}/${a}/${b}`)
      }
    }
    return out
  }

  async apply(steps: Step[]) {
    const touched: string[] = []
    for (const s of steps) {
      if (s.do === 'move') {
        const from = join(this.#repos, s.from)
        const to = join(this.#repos, s.to)
        await mkdir(dirname(to), { recursive: true })
        await rename(from, to)
        await prune(dirname(from), this.#repos)
        touched.push(`repos/${s.from}`, `repos/${s.to}`)
      } else if (s.do === 'write') {
        const file = join(this.#repos, s.at, 'gen', 'github.json')
        const text = json(s.at, s.github)
        if ((await readFile(file, 'utf8').catch(() => undefined)) === text) continue
        await mkdir(dirname(file), { recursive: true })
        await writeFile(file, text)
        touched.push(`repos/${s.at}/gen/github.json`)
      } else {
        const file = join(this.#repos, s.at, 'gen', 'github.json')
        await rm(file, { force: true })
        await prune(dirname(file), this.#repos)
        touched.push(`repos/${s.at}/gen/github.json`)
      }
    }
    return [...new Set(touched)]
  }
}
