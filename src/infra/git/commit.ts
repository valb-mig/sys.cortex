import { access } from 'node:fs/promises'
import { join } from 'node:path'
import type { Git } from '../../app/collect.ts'
import { git as run } from './git.ts'

const git = (cwd: string, env: NodeJS.ProcessEnv, args: string[]) => run(cwd, args, env)

const exists = (file: string) => access(file).then(() => true, () => false)

export class Commit implements Git {
  #root: string
  #env: NodeJS.ProcessEnv

  constructor(root: string, env: NodeJS.ProcessEnv = {}) {
    this.#root = root
    this.#env = env
  }

  async ready() {
    if (await git(this.#root, this.#env, ['diff', '--cached', '--name-only'])) {
      throw new Error('data.cortex has staged changes: commit or unstage them, then collect again')
    }
  }

  async commit(paths: string[], message: string) {
    if (!paths.length) return false
    await this.ready()
    const here: string[] = []
    const gone: string[] = []
    for (const p of paths) ((await exists(join(this.#root, p))) ? here : gone).push(p)
    if (here.length) await git(this.#root, this.#env, ['add', '-A', '--', ...here])
    if (gone.length) await git(this.#root, this.#env, ['rm', '-r', '-q', '--cached', '--ignore-unmatch', '--', ...gone])
    if (!(await git(this.#root, this.#env, ['diff', '--cached', '--name-only']))) return false
    await git(this.#root, this.#env, ['commit', '-q', '-m', message])
    return true
  }
}
