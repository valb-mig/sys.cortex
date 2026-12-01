import { jetstream, jetstreamManager, type JetStreamClient } from '@nats-io/jetstream'
import { connect, type NatsConnection } from '@nats-io/transport-node'
import { topic, type Event } from '../../core/event.ts'
import type { Bus } from '../../core/port.ts'

export type Opts = { url: string; user?: string; pass?: string; stream: string; age: number }

export class Nats implements Bus {
  #nc: NatsConnection
  #js: JetStreamClient

  private constructor(nc: NatsConnection, js: JetStreamClient) {
    this.#nc = nc
    this.#js = js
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
    return new Nats(nc, jetstream(nc))
  }

  async publish(e: Event) {
    await this.#js.publish(topic(e), JSON.stringify(e), { msgID: e.id })
  }

  async close() {
    await this.#nc.drain()
  }
}
