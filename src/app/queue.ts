import { Fault } from '../core/fault.ts'

const WAITS = [60_000, 300_000, 900_000]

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
