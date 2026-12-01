import { Reader } from './app/reader.ts'
import { sync } from './app/sync.ts'
import { CLIENTS, DATA, HOST, NATS, PORT } from './env.ts'
import { Nats } from './infra/bus/nats.ts'
import { Store } from './infra/fs/store.ts'
import { watch } from './infra/fs/watch.ts'
import { build } from './infra/http/app.ts'
import { keys } from './infra/http/auth.ts'

const fail = (e: unknown) => console.error(e)

const store = await Store.open(DATA)
const bus = await Nats.open(NATS)
const app = build(new Reader(store, bus, fail), await keys(CLIENTS), fail)
const stop = watch(DATA, sync(store, bus, fail))

await app.listen({ host: HOST, port: PORT })
console.log(`sys.cortex on http://${HOST}:${PORT}`)

for (const s of ['SIGINT', 'SIGTERM'] as const) {
  process.once(s, async () => {
    stop()
    await app.close()
    await bus.close()
    process.exit(0)
  })
}
