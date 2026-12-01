import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Client } from '../src/core/access.ts'
import { git } from '../src/infra/git/git.ts'

export const DATA = join(import.meta.dirname, 'data')
export const OPEN: Client = { name: 'site', private: false }
export const FULL: Client = { name: 'me', private: true }

export const ALONE = {
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'test',
  GIT_AUTHOR_EMAIL: 'test@invalid',
  GIT_COMMITTER_NAME: 'test',
  GIT_COMMITTER_EMAIL: 'test@invalid',
}

export const quiet = () => {}

export const sh = (cwd: string, ...args: string[]) => git(cwd, args, ALONE)

export async function temp() {
  const dir = await mkdtemp(join(tmpdir(), 'cortex-'))
  return { dir, drop: () => rm(dir, { recursive: true, force: true }) }
}

export async function copy() {
  const t = await temp()
  await cp(DATA, t.dir, { recursive: true })
  return t
}

export async function repo() {
  const c = await copy()
  await sh(c.dir, 'init', '-q', '-b', 'main')
  await sh(c.dir, 'add', '-A')
  await sh(c.dir, 'commit', '-qm', 'init')
  return c
}

export async function until(ok: () => boolean, ms = 3000) {
  const end = Date.now() + ms
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 20))
  }
}
