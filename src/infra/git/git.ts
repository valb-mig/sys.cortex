import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)

export const git = async (cwd: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
  (await exec('git', args, { cwd, env: { ...process.env, ...env }, maxBuffer: 1 << 24 })).stdout.trim()
