import { DeliverPolicy, jetstream } from '@nats-io/jetstream'
import { connect } from '@nats-io/transport-node'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { styleText } from 'node:util'
import { collect as run } from './app/collect.ts'
import type { Event } from './core/event.ts'
import { DATA, GITHUB, NATS } from './env.ts'
import { filter, line, plain } from './infra/cli/tail.ts'
import { Gen } from './infra/fs/gen.ts'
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

const DRY = { ready: async () => {}, commit: async () => false }

async function collect(args: string[]) {
  const { handle } = JSON.parse(await readFile(join(DATA, 'me', 'meta.json'), 'utf8')) as { handle: string }
  const git = args.includes('--no-commit') ? DRY : new Commit(DATA)
  const r = await run(new Hub(await token(GITHUB.token)), handle, GITHUB.orgs, new Gen(DATA), git)
  console.log(`${r.repos} repos, ${r.touched} changed, ${r.moved} moved, ${r.dropped} gone${r.committed ? ', committed' : ''}`)
}

const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'tail') await tail(args)
else if (cmd === 'collect') await collect(args)
else console.log(HELP)
