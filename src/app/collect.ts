import type { Hub } from '../core/port.ts'
import { id, type Github, type Remote } from '../core/repo.ts'

export type Local = { at: string; github?: string }

export type Step = { do: 'move'; from: string; to: string } | { do: 'write'; at: string; github: Github } | { do: 'drop'; at: string }

export type Disk = {
  scan(): Promise<Local[]>
  apply(steps: Step[]): Promise<string[]>
}

export type Git = {
  ready(): Promise<void>
  commit(paths: string[], message: string): Promise<boolean>
}

const MESSAGE = 'chore: atualiza dados do github nos repos'

const flip = (at: string) => (at.startsWith('public/') ? `private/${at.slice(7)}` : `public/${at.slice(8)}`)

export function plan(local: Local[], remote: Remote[]): Step[] {
  const held = new Map(local.flatMap((l) => (l.github ? [[l.github, l.at] as const] : [])))
  const there = new Set(local.map((l) => l.at))
  const seen = new Set<string>()
  const steps: Step[] = []
  for (const r of remote) {
    const to = `${r.private ? 'private' : 'public'}/${id(r)}`
    const from = held.get(r.github.id) ?? (there.has(to) ? undefined : there.has(flip(to)) ? flip(to) : undefined)
    if (from && from !== to) steps.push({ do: 'move', from, to })
    steps.push({ do: 'write', at: to, github: r.github })
    seen.add(r.github.id)
  }
  for (const l of local) if (l.github && !seen.has(l.github)) steps.push({ do: 'drop', at: l.at })
  return steps
}

export async function collect(hub: Hub, me: string, orgs: string[], disk: Disk, git: Git) {
  const remote: Remote[] = []
  for (const owner of [me, ...orgs]) {
    const { login, repos } = await hub.repos(owner)
    const org = login.toLowerCase() === me.toLowerCase() ? {} : { org: login }
    remote.push(...repos.filter((r) => !r.name.startsWith('.')).map((r) => ({ ...r, ...org })))
  }
  await git.ready()
  const steps = plan(await disk.scan(), remote)
  const touched = await disk.apply(steps)
  const committed = await git.commit(touched, MESSAGE)
  return {
    repos: remote.length,
    moved: steps.filter((s) => s.do === 'move').length,
    dropped: steps.filter((s) => s.do === 'drop').length,
    touched: touched.length,
    committed,
  }
}
