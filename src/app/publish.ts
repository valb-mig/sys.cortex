import { event } from '../core/event.ts'
import type { Bus, Mirror, Store } from '../core/port.ts'
import { snapshot, type Logo } from './snapshot.ts'

export const publish = (take: () => Promise<Store>, mirror: Mirror, bus: Bus, base: string, logo?: Logo) => async () => {
  if (!(await mirror.put(snapshot(await take(), base, logo)))) return
  await bus.publish(event('published', ['public']))
}
