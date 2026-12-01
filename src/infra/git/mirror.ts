import { copyFile, mkdir, readdir, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Fault } from '../../core/fault.ts'
import type { Mirror as Port } from '../../core/port.ts'
import type { Tree } from '../../core/tree.ts'
import { git } from './git.ts'

export type Remote = { dir: string; repo: string; key?: string; hosts?: string }

const WHO = 'sys.cortex'
const MAIL = 'sys.cortex@invalid'

const quote = (s: string) => `'${s.replaceAll("'", `'\\''`)}'`

const ssh = (key: string, hosts?: string) =>
  ['ssh', '-i', quote(key), '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes']
    .concat(hosts ? ['-o', `UserKnownHostsFile=${quote(hosts)}`, '-o', 'StrictHostKeyChecking=yes'] : [])
    .join(' ')

const safe = (p: string) => p.split('/').every((s) => s && s !== '.' && s !== '..' && s !== '.git')

export class Mirror implements Port {
  #dir: string
  #repo: string
  #env: NodeJS.ProcessEnv

  constructor({ dir, repo, key, hosts }: Remote) {
    this.#dir = dir
    this.#repo = repo
    this.#env = {
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      GIT_AUTHOR_NAME: WHO,
      GIT_AUTHOR_EMAIL: MAIL,
      GIT_COMMITTER_NAME: WHO,
      GIT_COMMITTER_EMAIL: MAIL,
      ...(key ? { GIT_SSH_COMMAND: ssh(key, hosts) } : {}),
    }
  }

  async put(tree: Tree) {
    await this.#init()
    await this.#write(tree)
    await this.#git('add', '-A')
    const next = await this.#git('write-tree')
    if (next === (await this.#remote())) return false
    const commit = await this.#git('commit-tree', next, '-m', 'publish')
    await this.#git('update-ref', 'refs/heads/main', commit)
    await this.#git('push', '-q', '--force', 'origin', 'main')
    return true
  }

  async #init() {
    await mkdir(this.#dir, { recursive: true })
    if (!(await readdir(this.#dir)).includes('.git')) await this.#git('init', '-q', '-b', 'main')
    await this.#git('config', 'remote.origin.url', this.#repo)
  }

  async #write(tree: Tree) {
    for (const p of tree.keys()) if (!safe(p)) throw new Fault('invalid', `unsafe path ${p}`)
    for (const e of await readdir(this.#dir)) if (e !== '.git') await rm(join(this.#dir, e), { recursive: true, force: true })
    for (const [p, blob] of tree) {
      const to = join(this.#dir, p)
      await mkdir(dirname(to), { recursive: true })
      await ('text' in blob ? writeFile(to, blob.text) : copyFile(blob.file, to))
    }
  }

  async #remote() {
    const sha = (await this.#git('ls-remote', 'origin', 'refs/heads/main')).split('\t')[0]
    if (!sha) return undefined
    const mine = await this.#git('rev-parse', '-q', '--verify', 'refs/heads/main').catch(() => '')
    if (sha !== mine) await this.#git('fetch', '-q', '--depth', '1', 'origin', 'main')
    return this.#git('rev-parse', `${sha}^{tree}`)
  }

  #git(...args: string[]) {
    return git(this.#dir, args, this.#env)
  }
}
