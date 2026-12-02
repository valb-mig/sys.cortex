import type { Hub } from '../core/port.ts'
import { id, type Github, type Remote } from '../core/repo.ts'

export type Local = { at: string; github?: string }

export type Ref = { name: string; org?: string }

export type Step = { do: 'move'; from: string; to: string } | { do: 'write'; at: string; github: Github } | { do: 'drop'; at: string }

export type Disk = {
  scan(): Promise<Local[]>
  apply(steps: Step[]): Promise<string[]>
  projects(): Promise<{ at: string; text: string }[]>
  put(at: string, text: string): Promise<void>
}

export type Git = {
  ready(): Promise<void>
  commit(paths: string[], message: string): Promise<boolean>
  push(): Promise<boolean>
}

const MESSAGE = 'chore: atualiza dados do github nos repos'

const ref = (at: string): Ref => {
  const [, a = '', b] = at.split('/')
  return b ? { org: a, name: b } : { name: a }
}

const refs = (text: string) => {
  const d = JSON.parse(text) as { repos?: string[]; orgs?: Record<string, string[]> }
  return [...(d.repos ?? []), ...Object.entries(d.orgs ?? {}).flatMap(([o, names]) => names.map((n) => `${o}/${n}`))]
}

export function retarget(text: string, from: Ref, to: Ref): string | undefined {
  if (from.org !== to.org || !refs(text).includes(id(from))) return undefined
  const scope = from.org ? new RegExp(`("orgs"\\s*:\\s*\\{[^}]*?"${from.org}"\\s*:\\s*\\[)([^\\]]*)(\\])`) : /("repos"\s*:\s*\[)([^\]]*)(\])/
  const m = scope.exec(text)
  if (!m) return undefined
  const out = `${text.slice(0, m.index)}${m[1]}${m[2]!.replace(JSON.stringify(from.name), JSON.stringify(to.name))}${m[3]}${text.slice(m.index + m[0].length)}`
  const want = refs(text).map((r) => (r === id(from) ? id(to) : r))
  return JSON.stringify(refs(out)) === JSON.stringify(want) ? out : undefined
}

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
  const moves = steps.flatMap((s) => (s.do === 'move' ? [{ from: ref(s.from), to: ref(s.to) }] : []))
  const renamed = moves.filter((m) => id(m.from) !== id(m.to))
  for (const p of renamed.length ? await disk.projects() : []) {
    const text = renamed.reduce((t, r) => retarget(t, r.from, r.to) ?? t, p.text)
    if (text === p.text) continue
    await disk.put(p.at, text)
    touched.push(p.at)
  }
  let committed: boolean
  try {
    committed = await git.commit(touched, MESSAGE)
  } catch (e) {
    const hint = renamed.map((r) => `${id(r.from)} is now ${id(r.to)} on GitHub`)
    throw new Error([(e as Error).message, ...hint].join('\n'))
  }
  let pushed = false
  let warning: string | undefined
  if (committed) {
    try {
      pushed = await git.push()
    } catch (e) {
      warning = `push failed, will retry next time: ${(e as Error).message.split('\n')[0]}`
    }
  }
  return {
    repos: remote.length,
    moved: moves.length,
    renamed: renamed.length,
    dropped: steps.filter((s) => s.do === 'drop').length,
    touched: touched.length,
    committed,
    pushed,
    warning,
  }
}
