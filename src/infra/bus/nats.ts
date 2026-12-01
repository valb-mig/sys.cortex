import { DeliverPolicy, jetstream, jetstreamManager, type JetStreamClient } from '@nats-io/jetstream'
import { connect, type NatsConnection } from '@nats-io/transport-node'
import { topic, type Event } from '../../core/event.ts'
import type { Bus } from '../../core/port.ts'

export type Opts = { url: string; user?: string; pass?: string; stream: string; age: number }

export class Nats implements Bus {
  #nc: NatsConnection
  #js: JetStreamClient
  #stream: string

  private constructor(nc: NatsConnection, js: JetStreamClient, stream: string) {
    this.#nc = nc
    this.#js = js
    this.#stream = stream
  }

  static async open(o: Opts) {
    const nc = await connect({
      servers: o.url,
      user: o.user,
      pass: o.pass,
      name: 'sys.cortex',
      waitOnFirstConnect: true,
      maxReconnectAttempts: -1,
    })
    const jsm = await jetstreamManager(nc)
    const cfg = { subjects: ['cortex.>'], max_age: o.age }
    const has = await jsm.streams.info(o.stream).then(
      () => true,
      () => false,
    )
    if (has) await jsm.streams.update(o.stream, cfg)
    else await jsm.streams.add({ name: o.stream, ...cfg })
    return new Nats(nc, jetstream(nc), o.stream)
  }

  async publish(e: Event) {
    await this.#js.publish(topic(e), JSON.stringify(e), { msgID: e.id })
  }

  async listen(filter: string, fn: (e: Event) => void, fail: (e: unknown) => void) {
    const c = await this.#js.consumers.get(this.#stream, { filter_subjects: filter, deliver_policy: DeliverPolicy.LastPerSubject })
    const msgs = await c.consume()
    void (async () => {
      for await (const m of msgs) {
        try {
          fn(m.json<Event>())
        } catch (e) {
          fail(e)
        }
      }
    })()
    return () => void msgs.stop()
  }

  async close() {
    await this.#nc.drain()
  }
}
