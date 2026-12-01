import { event } from '../core/event.ts'
import { Fault } from '../core/fault.ts'
import type { Bus, Mirror, Store } from '../core/port.ts'
import { snapshot } from './snapshot.ts'

const WAITS = [60_000, 300_000, 900_000]

export const publish = (take: () => Promise<Store>, mirror: Mirror, bus: Bus, base: string) => async () => {
  if (!(await mirror.put(snapshot(await take(), base)))) return
  await bus.publish(event('published', ['public']))
}

export function queue(run: () => Promise<void>, fail: (e: unknown) => void, waits = WAITS) {
  let busy = false
  let again = false
  let tries = 0
  let timer: NodeJS.Timeout | undefined
  const go = async (): Promise<void> => {
    clearTimeout(timer)
    if (busy) {
      again = true
      return
    }
    busy = true
    try {
      await run()
      tries = 0
    } catch (e) {
      fail(e)
      if (!(e instanceof Fault)) timer = setTimeout(go, waits[Math.min(tries++, waits.length - 1)])
    }
    busy = false
    if (!again) return
    again = false
    return go()
  }
  return { go, stop: () => clearTimeout(timer) }
}
