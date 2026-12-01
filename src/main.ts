import { fileURLToPath } from 'node:url'
import { Live } from './app/live.ts'
import { publish } from './app/publish.ts'
import { queue } from './app/queue.ts'
import { Reader } from './app/reader.ts'
import { sync } from './app/sync.ts'
import { CLIENTS, DATA, HOST, LIVE, NATS, PORT, PUBLIC } from './env.ts'
import { Nats } from './infra/bus/nats.ts'
import { Store } from './infra/fs/store.ts'
import { watch } from './infra/fs/watch.ts'
import { checkout, head } from './infra/git/head.ts'
import { Hook } from './infra/hook/hook.ts'
import { Mirror } from './infra/git/mirror.ts'
import { build } from './infra/http/app.ts'
import { keys } from './infra/http/auth.ts'

const fail = (e: unknown) => console.error(e)
const LOGO = { dark: fileURLToPath(new URL('../docs/logo.svg', import.meta.url)), light: fileURLToPath(new URL('../docs/logo-light.svg', import.meta.url)) }

const store = await Store.open(DATA)
const bus = await Nats.open(NATS)
const live = new Live(LIVE && new Hook(LIVE.url, LIVE.token), bus, fail)
const app = build(new Reader(store, bus, fail, (k) => live.get(k)), await keys(CLIENTS), fail)
const stops = [watch(DATA, sync(store, bus, fail)), await bus.listen('cortex.live.>', (e) => live.take(e), fail), () => live.stop()]

if (PUBLIC) {
  const { head: dir, url } = PUBLIC
  const take = async () => Store.open(await checkout(DATA, dir))
  const q = queue(publish(take, new Mirror(PUBLIC), bus, url, LOGO), fail)
  stops.push(head(DATA, q.go, fail), q.stop)
}

await app.listen({ host: HOST, port: PORT })
console.log(`sys.cortex on http://${HOST}:${PORT}${PUBLIC ? `, public copy at ${PUBLIC.url}` : ''}`)

for (const s of ['SIGINT', 'SIGTERM'] as const) {
  process.once(s, async () => {
    for (const stop of stops) stop()
    await app.close()
    await bus.close()
    process.exit(0)
  })
}
