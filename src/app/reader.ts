import { visible, type Client } from '../core/access.ts'
import { event } from '../core/event.ts'
import { Fault } from '../core/fault.ts'
import type { Bus, Store } from '../core/port.ts'

const miss = (): never => {
  throw new Fault('not_found')
}

const own = (r: Record<string, string>, k: string) => (Object.hasOwn(r, k) ? r[k]! : miss())

export class Reader {
  #store: Store
  #bus: Bus
  #fail: (e: unknown) => void

  constructor(store: Store, bus: Bus, fail: (e: unknown) => void) {
    this.#store = store
    this.#bus = bus
    this.#fail = fail
  }

  me(c: Client) {
    this.#emit(c, 'me')
    return this.#store.me()
  }

  projects(c: Client) {
    this.#emit(c, 'projects')
    return this.#open(c)
  }

  featured(c: Client) {
    this.#emit(c, 'projects', 'featured')
    const open = new Map(this.#open(c).map((p) => [p.slug, p]))
    return this.#store.featured().flatMap((s) => open.get(s) ?? [])
  }

  project(c: Client, slug: string) {
    this.#emit(c, 'projects', slug)
    return this.#project(c, slug)
  }

  asset(c: Client, slug: string, ...key: string[]) {
    this.#emit(c, 'projects', slug, ...key)
    this.#project(c, slug)
    return this.#store.path(slug, key.join('/')) ?? miss()
  }

  protocols(c: Client) {
    this.#emit(c, 'protocols')
    return this.#store.protocols()
  }

  protocol(c: Client, name: string) {
    this.#emit(c, 'protocols', name)
    return this.#protocol(name)
  }

  topic(c: Client, name: string, topic: string) {
    this.#emit(c, 'protocols', name, topic)
    return own(this.#protocol(name).topics, topic)
  }

  stack(c: Client, name: string, id: string) {
    this.#emit(c, 'protocols', name, 'stack', id)
    return own(this.#protocol(name).stack, id)
  }

  #open(c: Client) {
    return this.#store.projects().filter((p) => visible(c, p.visibility))
  }

  #project(c: Client, slug: string) {
    return this.#open(c).find((p) => p.slug === slug) ?? miss()
  }

  #protocol(name: string) {
    return this.#store.protocols().find((p) => p.name === name) ?? miss()
  }

  #emit(c: Client, ...subject: string[]) {
    this.#bus.publish(event('read', subject, c.name)).catch(this.#fail)
  }
}
