import type { Visibility } from './access.ts'
import type { Repo } from './repo.ts'
import type { Text } from './text.ts'

export type Os = 'linux' | 'windows' | 'macos' | 'android' | 'ios'

export type Target = {
  kind: 'web' | 'desktop' | 'mobile' | 'cli' | 'lib' | 'service' | 'extension'
  os?: Os[]
  url?: string
  download?: string
  store?: string
  install?: string[]
}

export type Assets = { icon?: string; cover?: string; shots: string[] }

export type Project = {
  slug: string
  name: string
  tagline: Text
  status: 'idea' | 'active' | 'paused' | 'done' | 'archived'
  visibility: Visibility
  started?: string
  repos: Repo[]
  tags?: string[]
  links?: Record<string, string>
  targets?: Target[]
  about: Partial<Text>
  assets: Assets
}
