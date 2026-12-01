import { event } from '../core/event.ts'
import type { Bus, Mirror, Store } from '../core/port.ts'
import { snapshot } from './snapshot.ts'

export const publish = (take: () => Promise<Store>, mirror: Mirror, bus: Bus, base: string) => async () => {
  if (!(await mirror.put(snapshot(await take(), base)))) return
  await bus.publish(event('published', ['public']))
}
