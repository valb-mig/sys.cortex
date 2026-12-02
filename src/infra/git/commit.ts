import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Git } from '../../app/collect.ts'
import { git as run } from './git.ts'
import { checkout } from './head.ts'

const exists = (file: string) => access(file).then(() => true, () => false)

export type Check = (dir: string) => Promise<unknown>

export class Commit implements Git {
  #root: string
  #env: NodeJS.ProcessEnv
  #check?: Check

  constructor(root: string, env: NodeJS.ProcessEnv = {}, check?: Check) {
    this.#root = root
    this.#env = env
    this.#check = check
  }

  async ready() {
    if (await this.#git('diff', '--cached', '--name-only')) {
      throw new Error('data.cortex has staged changes: commit or unstage them, then collect again')
    }
  }

  async commit(paths: string[], message: string) {
    if (!paths.length) return false
    await this.ready()
    const here: string[] = []
    const gone: string[] = []
    for (const p of paths) ((await exists(join(this.#root, p))) ? here : gone).push(p)
    if (here.length) await this.#git('add', '-A', '--', ...here)
    if (gone.length) await this.#git('rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', ...gone)
    if (!(await this.#git('diff', '--cached', '--name-only'))) return false
    try {
      await this.#verify()
    } catch (e) {
      await this.#git('reset', '-q')
      throw new Error(`not committed, the result would be invalid: ${(e as Error).message}`)
    }
    await this.#git('commit', '-q', '-m', message)
    return true
  }

  async push() {
    if (!(await this.#git('rev-parse', '--abbrev-ref', '@{u}').catch(() => ''))) return false
    await this.#git('push', '-q')
    return true
  }

  async #verify() {
    if (!this.#check) return
    const tree = await this.#git('write-tree')
    const dir = await mkdtemp(join(tmpdir(), 'cortex-collect-'))
    try {
      await this.#check(await checkout(this.#root, dir, tree))
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  #git(...args: string[]) {
    return run(this.#root, args, this.#env)
  }
}
