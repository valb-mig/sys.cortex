import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Client } from '../src/core/access.ts'

export const DATA = join(import.meta.dirname, 'data')
export const OPEN: Client = { name: 'site', private: false }
export const FULL: Client = { name: 'me', private: true }

export const quiet = () => {}

export async function copy() {
  const dir = await mkdtemp(join(tmpdir(), 'cortex-'))
  await cp(DATA, dir, { recursive: true })
  return { dir, drop: () => rm(dir, { recursive: true, force: true }) }
}

export async function until(ok: () => boolean, ms = 3000) {
  const end = Date.now() + ms
  while (!ok()) {
    if (Date.now() > end) throw new Error('timed out')
    await new Promise((r) => setTimeout(r, 20))
  }
}
