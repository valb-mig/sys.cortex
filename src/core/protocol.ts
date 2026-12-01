export type Protocol = {
  name: string
  summary: string
  status: 'draft' | 'stable'
  applies: string[]
  topics: Record<string, string>
  stack: Record<string, string>
}
