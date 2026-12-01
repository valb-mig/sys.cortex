import assert from 'node:assert/strict'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { collect, plan } from '../src/app/collect.ts'
import type { Hub } from '../src/core/port.ts'
import type { Github, Remote } from '../src/core/repo.ts'
import { Store } from '../src/infra/fs/store.ts'
import { Gen } from '../src/infra/fs/gen.ts'
import { Commit } from '../src/infra/git/commit.ts'
import { ALONE, repo, sh } from './kit.ts'

const gh = (id: string, stars = 0): Github => ({
  id,
  topics: [],
  languages: { Rust: 10 },
  stars,
  forks: 0,
  watchers: 0,
  issues: 0,
  archived: false,
  created: '2026-01-02T03:04:05Z',
})

const remote = (name: string, id: string, extra: Partial<Remote> = {}): Remote => ({ name, private: false, github: gh(id), ...extra })

const fake = (owners: Record<string, Omit<Remote, 'org'>[]>): Hub => ({
  repos: async (owner) => ({ login: owner, repos: owners[owner] ?? [] }),
})

const exists = (file: string) => access(file).then(() => true, () => false)

test('plans writes, moves by github id and drops repos that are gone', () => {
  const steps = plan(
    [
      { at: 'public/kept', github: 'K' },
      { at: 'public/flipped', github: 'F' },
      { at: 'public/hand' },
      { at: 'public/gone', github: 'G' },
      { at: 'public/old-name', github: 'R' },
    ],
    [
      remote('kept', 'K'),
      remote('flipped', 'F', { private: true }),
      remote('hand', 'H', { private: true }),
      remote('site', 'S', { org: 'acme' }),
      remote('new-name', 'R'),
    ],
  )
  assert.deepEqual(
    steps.map((s) => (s.do === 'move' ? `move ${s.from} > ${s.to}` : `${s.do} ${s.at}`)),
    [
      'write public/kept',
      'move public/flipped > private/flipped',
      'write private/flipped',
      'move public/hand > private/hand',
      'write private/hand',
      'write public/acme/site',
      'move public/old-name > public/new-name',
      'write public/new-name',
      'drop public/gone',
    ],
  )
})

test('collects into the data folder, commits only what it wrote, and only when it changed', async () => {
  const c = await repo()
  try {
    const hub = fake({
      ada: [
        { name: 'ada-tool', private: false, github: gh('R_tool', 5) },
        { name: 'alpha.secret', private: true, github: gh('R_secret') },
        { name: '.dotfiles', private: false, github: gh('R_dot') },
      ],
      'ada-org': [{ name: 'alpha-web', private: false, github: gh('R_web') }],
    })
    const git = new Commit(c.dir, ALONE)
    await writeFile(join(c.dir, 'me/about.pt.md'), 'rascunho\n')

    const first = await collect(hub, 'ada', ['ada-org'], new Gen(c.dir), git)
    assert.equal(first.repos, 3)
    assert.equal(first.committed, true)
    assert.equal(await sh(c.dir, 'log', '-1', '--format=%s'), 'chore: atualiza dados do github nos repos')
    assert.equal(await sh(c.dir, 'status', '--porcelain'), 'M me/about.pt.md')
    const tool = JSON.parse(await readFile(join(c.dir, 'repos/public/ada-tool/gen/github.json'), 'utf8'))
    assert.equal(tool.stars, 5)
    assert.equal(tool.$schema, '../../../../schema/github.json')
    assert.equal(await exists(join(c.dir, 'repos/public/.dotfiles')), false)
    await Store.open(c.dir)

    const again = await collect(hub, 'ada', ['ada-org'], new Gen(c.dir), git)
    assert.equal(again.touched, 0)
    assert.equal(again.committed, false)
  } finally {
    await c.drop()
  }
})

test('moves a repo folder with its hand files when github flips it to private', async () => {
  const c = await repo()
  try {
    const repos = (priv: boolean) =>
      fake({
        ada: [
          { name: 'ada-tool', private: priv, github: gh('R_tool') },
          { name: 'alpha.secret', private: true, github: gh('R_secret') },
        ],
        'ada-org': [{ name: 'alpha-web', private: false, github: gh('R_web') }],
      })
    const git = new Commit(c.dir, ALONE)
    await collect(repos(false), 'ada', ['ada-org'], new Gen(c.dir), git)
    const r = await collect(repos(true), 'ada', ['ada-org'], new Gen(c.dir), git)
    assert.equal(r.moved, 1)
    assert.equal(r.committed, true)
    assert.equal(await exists(join(c.dir, 'repos/public/ada-tool')), false)
    assert.equal(await exists(join(c.dir, 'repos/private/ada-tool/meta.json')), true)
    assert.equal(await exists(join(c.dir, 'repos/private/ada-tool/assets/icon.svg')), true)
    assert.equal(await sh(c.dir, 'status', '--porcelain'), '')
    const s = await Store.open(c.dir)
    assert.equal(s.repos().find((x) => x.name === 'ada-tool')?.visibility, 'private')
  } finally {
    await c.drop()
  }
})

test('drops data of a repo that left github and refuses to commit over staged work', async () => {
  const c = await repo()
  try {
    const git = new Commit(c.dir, ALONE)
    const hub = fake({ ada: [{ name: 'ada-tool', private: false, github: gh('R_tool') }], 'ada-org': [] })
    await mkdir(join(c.dir, 'notes'), { recursive: true })
    await writeFile(join(c.dir, 'notes/x.md'), 'x\n')
    await sh(c.dir, 'add', 'notes/x.md')
    await assert.rejects(collect(hub, 'ada', ['ada-org'], new Gen(c.dir), git), /staged changes/)
    assert.equal(await sh(c.dir, 'rev-list', '--count', 'HEAD'), '1')
    assert.equal(await exists(join(c.dir, 'repos/private/alpha.secret/gen/github.json')), true)
    await sh(c.dir, 'reset', '-q')

    const r = await collect(hub, 'ada', ['ada-org'], new Gen(c.dir), git)
    assert.equal(r.dropped, 2)
    assert.equal(await exists(join(c.dir, 'repos/public/ada-org')), false)
    assert.equal(await exists(join(c.dir, 'repos/private/alpha.secret')), false)
    assert.equal(await exists(join(c.dir, 'repos/public/ada-tool/meta.json')), true)
    assert.equal(await sh(c.dir, 'status', '--porcelain'), '?? notes/')
  } finally {
    await c.drop()
  }
})
