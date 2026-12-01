import type { Event } from './event.ts'
import type { Me } from './me.ts'
import type { Project } from './project.ts'
import type { Protocol } from './protocol.ts'
import type { Remote, Repo } from './repo.ts'
import type { Tree } from './tree.ts'

export type Store = {
  me(): Me
  projects(): Project[]
  featured(): string[]
  protocols(): Protocol[]
  repos(): Repo[]
  path(at: string, key: string): string | undefined
  reload(): Promise<void>
}

export type Bus = {
  publish(e: Event): Promise<void>
  listen(filter: string, fn: (e: Event) => void, fail: (e: unknown) => void): Promise<() => void>
  close(): Promise<void>
}

export type Hub = {
  repos(owner: string): Promise<{ login: string; repos: Omit<Remote, 'org'>[] }>
}

export type Sink = {
  put(key: string, value: unknown): Promise<void>
}

export type Mirror = {
  put(tree: Tree): Promise<boolean>
}
