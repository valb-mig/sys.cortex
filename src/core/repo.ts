import type { Visibility } from './access.ts'
import type { Assets } from './project.ts'

export type Ci = 'success' | 'failure' | 'pending' | 'error' | 'expected'

export type Github = {
  id: string
  description?: string
  homepage?: string
  topics: string[]
  languages: Record<string, number>
  stars: number
  forks: number
  watchers: number
  issues: number
  license?: string
  branch?: string
  archived: boolean
  created: string
  pushed?: string
  release?: { tag: string; at?: string }
  ci?: Ci
}

export type Repo = {
  name: string
  org?: string
  visibility: Visibility
  stack?: string[]
  github?: Github
  assets: Assets
}

export type Remote = { name: string; org?: string; private: boolean; github: Github }

export const MARKS = ['meta.json', 'gen', 'assets']

export const id = (r: { name: string; org?: string }) => (r.org ? `${r.org}/${r.name}` : r.name)
