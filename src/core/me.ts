import type { Text } from './text.ts'

export type Tech = { id: string; name: string; level: number }

export type Skill = Tech & {
  kind: 'language' | 'runtime' | 'database' | 'tool' | 'devops'
  frameworks?: Tech[]
}

export type Me = {
  name: string
  handle: string
  role: Text
  headline?: Text
  links?: Record<string, string>
  stack?: Skill[]
  about: Partial<Text>
}
