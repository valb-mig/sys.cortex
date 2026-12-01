import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { Hub as Port } from '../../core/port.ts'
import type { Ci, Github } from '../../core/repo.ts'

const ENDPOINT = 'https://api.github.com/graphql'
const PAGE = 30
const WAIT = [2_000, 10_000]

const QUERY = `query($login: String!, $after: String, $n: Int!) {
  repositoryOwner(login: $login) {
    login
    repositories(first: $n, after: $after, ownerAffiliations: OWNER, isFork: false, orderBy: { field: NAME, direction: ASC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id name description homepageUrl isPrivate isArchived createdAt pushedAt
        stargazerCount forkCount
        watchers { totalCount }
        issues(states: OPEN) { totalCount }
        licenseInfo { spdxId }
        repositoryTopics(first: 20) { nodes { topic { name } } }
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
        latestRelease { tagName publishedAt }
        defaultBranchRef { name target { ... on Commit { statusCheckRollup { state } } } }
      }
    }
  }
}`

type Node = {
  id: string
  name: string
  description: string | null
  homepageUrl: string | null
  isPrivate: boolean
  isArchived: boolean
  createdAt: string
  pushedAt: string | null
  stargazerCount: number
  forkCount: number
  watchers: { totalCount: number }
  issues: { totalCount: number }
  licenseInfo: { spdxId: string | null } | null
  repositoryTopics: { nodes: { topic: { name: string } }[] }
  languages: { edges: { size: number; node: { name: string } }[] }
  latestRelease: { tagName: string; publishedAt: string | null } | null
  defaultBranchRef: { name: string; target: { statusCheckRollup?: { state: string } | null } | null } | null
}

type Page = {
  data?: {
    repositoryOwner: {
      login: string
      repositories: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Node[] }
    } | null
  }
  errors?: { message: string }[]
}

const exec = promisify(execFile)

const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

export const token = async (given?: string) => given || (await exec('gh', ['auth', 'token'])).stdout.trim()

export const github = (n: Node): Github => ({
  id: n.id,
  description: n.description || undefined,
  homepage: n.homepageUrl || undefined,
  topics: n.repositoryTopics.nodes.map((t) => t.topic.name),
  languages: Object.fromEntries(n.languages.edges.map((e) => [e.node.name, e.size])),
  stars: n.stargazerCount,
  forks: n.forkCount,
  watchers: n.watchers.totalCount,
  issues: n.issues.totalCount,
  license: n.licenseInfo?.spdxId && n.licenseInfo.spdxId !== 'NOASSERTION' ? n.licenseInfo.spdxId : undefined,
  branch: n.defaultBranchRef?.name,
  archived: n.isArchived,
  created: n.createdAt,
  pushed: n.pushedAt ?? undefined,
  release: n.latestRelease ? { tag: n.latestRelease.tagName, at: n.latestRelease.publishedAt ?? undefined } : undefined,
  ci: n.defaultBranchRef?.target?.statusCheckRollup?.state.toLowerCase() as Ci | undefined,
})

export class Hub implements Port {
  #token: string

  constructor(token: string) {
    this.#token = token
  }

  async repos(owner: string) {
    const repos = []
    let login = owner
    let after: string | null = null
    do {
      const page: Page = await this.#ask({ login: owner, after, n: PAGE })
      if (page.errors?.length) throw new Error(`github ${owner}: ${page.errors.map((e) => e.message).join('; ')}`)
      const o = page.data?.repositoryOwner
      if (!o) throw new Error(`github ${owner}: no such user or org`)
      login = o.login
      repos.push(...o.repositories.nodes.map((n) => ({ name: n.name, private: n.isPrivate, github: github(n) })))
      after = o.repositories.pageInfo.hasNextPage ? o.repositories.pageInfo.endCursor : null
    } while (after)
    return { login, repos }
  }

  async #ask(variables: Record<string, unknown>): Promise<Page> {
    for (let i = 0; ; i++) {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { authorization: `bearer ${this.#token}`, 'content-type': 'application/json', 'user-agent': 'sys.cortex' },
        body: JSON.stringify({ query: QUERY, variables }),
      })
      if (res.ok) return (await res.json()) as Page
      if (res.status < 500 || i >= WAIT.length) throw new Error(`github: HTTP ${res.status}`)
      await sleep(WAIT[i]!)
    }
  }
}
