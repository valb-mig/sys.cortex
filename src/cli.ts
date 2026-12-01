import { DeliverPolicy, jetstream } from '@nats-io/jetstream'
import { connect } from '@nats-io/transport-node'
import { styleText } from 'node:util'
import type { Event } from './core/event.ts'
import { NATS } from './env.ts'
import { filter, line, plain } from './infra/cli/tail.ts'

const HELP = `cortex tail [type] [subject]   events from the last 30 minutes, then live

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

const [cmd, ...args] = process.argv.slice(2)
if (cmd === 'tail') await tail(args)
else console.log(HELP)
