import type { Event } from './event.ts'
import type { Me } from './me.ts'
import type { Project } from './project.ts'
import type { Protocol } from './protocol.ts'
import type { Tree } from './tree.ts'

export type Store = {
  me(): Me
  projects(): Project[]
  featured(): string[]
  protocols(): Protocol[]
  path(slug: string, key: string): string | undefined
  reload(): Promise<void>
}

export type Bus = {
  publish(e: Event): Promise<void>
  listen(filter: string, fn: (e: Event) => void, fail: (e: unknown) => void): Promise<() => void>
  close(): Promise<void>
}

export type Sink = {
  put(key: string, value: unknown): Promise<void>
}

export type Mirror = {
  put(tree: Tree): Promise<boolean>
}
