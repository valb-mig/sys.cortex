import type { Event } from '../../core/event.ts'
import type { Bus } from '../../core/port.ts'

export class Memory implements Bus {
  seen: Event[] = []

  async publish(e: Event) {
    this.seen.push(e)
  }

  async close() {}
}
