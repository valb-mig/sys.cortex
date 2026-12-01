import { publish, queue } from './app/publish.ts'
import { Reader } from './app/reader.ts'
import { sync } from './app/sync.ts'
import { CLIENTS, DATA, HOST, NATS, PORT, PUBLIC } from './env.ts'
import { Nats } from './infra/bus/nats.ts'
import { Store } from './infra/fs/store.ts'
import { watch } from './infra/fs/watch.ts'
import { checkout, head } from './infra/git/head.ts'
import { Mirror } from './infra/git/mirror.ts'
import { build } from './infra/http/app.ts'
import { keys } from './infra/http/auth.ts'

const fail = (e: unknown) => console.error(e)

const store = await Store.open(DATA)
const bus = await Nats.open(NATS)
const app = build(new Reader(store, bus, fail), await keys(CLIENTS), fail)
const stops = [watch(DATA, sync(store, bus, fail))]

if (PUBLIC) {
  const { head: dir, url } = PUBLIC
  const take = async () => Store.open(await checkout(DATA, dir))
  const q = queue(publish(take, new Mirror(PUBLIC), bus, url), fail)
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
