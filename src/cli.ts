import { DeliverPolicy, jetstream } from '@nats-io/jetstream'
import { connect } from '@nats-io/transport-node'
import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { styleText } from 'node:util'
import { collect as run } from './app/collect.ts'
import type { Event } from './core/event.ts'
import { DATA, GITHUB, NATS } from './env.ts'
import { filter, line, plain } from './infra/cli/tail.ts'
import { Gen } from './infra/fs/gen.ts'
import { Store } from './infra/fs/store.ts'
import { Commit } from './infra/git/commit.ts'
import { Hub, token } from './infra/github/hub.ts'

const HELP = `cortex tail [type] [subject]   events from the last 30 minutes, then live
cortex collect [--no-commit]   GitHub data of your repos and CORTEX_GITHUB_ORGS into repos/

  cortex tail                     everything
  cortex tail live                live state, like music
  cortex tail read projects/corvo reads of one project`

const SINCE = 30 * 60_000

async function tail(args: string[]) {
  const nc = await connect({ servers: NATS.url, user: NATS.user, pass: NATS.pass, name: 'cortex cli' })
  process.once('SIGINT', () => void nc.close().then(() => process.exit(0)))
  const c = await jetstream(nc).consumers.get(NATS.stream, {
    filter_subjects: filter(args),
    deliver_policy: DeliverPolicy.StartTime,
    opt_start_time: new Date(Date.now() - SINCE).toISOString(),
  })
  const paint = process.stdout.isTTY ? styleText : plain
  for await (const m of await c.consume()) console.log(line(m.json<Event>(), paint))
}

const DRY = { ready: async () => {}, commit: async () => false, push: async () => false }

const notify = (text: string) =>
  new Promise<void>((ok) => execFile('notify-send', ['-a', 'sys.cortex', '-u', 'critical', 'cortex collect', text], () => ok()))

async function collect(args: string[]) {
  const { handle } = JSON.parse(await readFile(join(DATA, 'me', 'meta.json'), 'utf8')) as { handle: string }
  const git = args.includes('--no-commit') ? DRY : new Commit(DATA, {}, (dir) => Store.open(dir))
  try {
    const r = await run(new Hub(await token(GITHUB.token)), handle, GITHUB.orgs, new Gen(DATA), git)
    const done = [r.committed && 'committed', r.pushed && 'pushed'].filter(Boolean).join(', ')
    console.log(`${r.repos} repos, ${r.touched} changed, ${r.moved} moved, ${r.renamed} renamed, ${r.dropped} gone${done ? `, ${done}` : ''}`)
    if (r.warning) console.warn(r.warning)
  } catch (e) {
    console.error((e as Error).message)
    await notify((e as Error).message)
    process.exitCode = 1
  }
}

const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'tail') await tail(args)
else if (cmd === 'collect') await collect(args)
else console.log(HELP)
