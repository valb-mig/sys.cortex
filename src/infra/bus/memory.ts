import { match, topic, type Event } from '../../core/event.ts'
import type { Bus } from '../../core/port.ts'

type Sub = { filter: string; fn: (e: Event) => void; fail: (e: unknown) => void }

export class Memory implements Bus {
  seen: Event[] = []
  #subs = new Set<Sub>()

  async publish(e: Event) {
    this.seen.push(e)
    for (const s of this.#subs) {
      if (!match(s.filter, topic(e))) continue
      try {
        s.fn(e)
      } catch (x) {
        s.fail(x)
      }
    }
  }

  async listen(filter: string, fn: (e: Event) => void, fail: (e: unknown) => void) {
    const s = { filter, fn, fail }
    this.#subs.add(s)
    return () => void this.#subs.delete(s)
  }

  async close() {}
}
