import { spawn } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { watch } from '../fs/watch.ts'
import { git } from './git.ts'

export function head(root: string, done: () => void, fail: (e: unknown) => void, wait = 500) {
  let last: string | undefined
  const check = () =>
    git(root, ['rev-parse', 'HEAD']).then((sha) => {
      if (sha === last) return
      last = sha
      done()
    }, fail)
  void check()
  return watch(join(root, '.git'), () => void check(), wait, [])
}

export async function checkout(root: string, dir: string, ref = 'HEAD') {
  await rm(dir, { recursive: true, force: true })
  await mkdir(dir, { recursive: true })
  await new Promise<void>((ok, no) => {
    const src = spawn('git', ['archive', '--format=tar', ref], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] })
    const tar = spawn('tar', ['-x', '-C', dir], { stdio: ['pipe', 'ignore', 'inherit'] })
    src.stdout.pipe(tar.stdin)
    let left = 2
    const end = (name: string) => (code: number | null) => {
      if (code !== 0) return no(new Error(`${name} exited with ${code}`))
      if (--left === 0) ok()
    }
    src.on('error', no).on('close', end('git archive'))
    tar.on('error', no).on('close', end('tar'))
  })
  return dir
}
