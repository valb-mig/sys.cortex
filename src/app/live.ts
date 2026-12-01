import { event, type Event } from '../core/event.ts'
import { music, same, type Music } from '../core/live.ts'
import type { Bus, Sink } from '../core/port.ts'
import { queue } from './queue.ts'

export class Live {
  #last: Music | undefined
  #push: ReturnType<typeof queue> | undefined

  constructor(sink: Sink | undefined, bus: Bus, fail: (e: unknown) => void, waits?: number[]) {
    this.#push =
      sink &&
      queue(
        async () => {
          if (!this.#last) return
          await sink.put('music', this.#last)
          await bus.publish(event('published', ['live', 'music']))
        },
        fail,
        waits,
      )
  }

  take(e: Event) {
    if (e.type !== 'live' || e.subject.join('/') !== 'music') return
    const m = music(e.data, e.time)
    if (same(this.#last, m)) return
    this.#last = m
    void this.#push?.go()
  }

  get(key: string) {
    return key === 'music' ? this.#last : undefined
  }

  stop() {
    this.#push?.stop()
  }
}
