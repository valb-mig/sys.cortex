import type { Client } from '../core/access.ts'
import { event } from '../core/event.ts'
import { Fault } from '../core/fault.ts'
import type { Bus, Store } from '../core/port.ts'
import { id } from '../core/repo.ts'
import { featured, open, repos } from './scope.ts'

const miss = (): never => {
  throw new Fault('not_found')
}

const own = (r: Record<string, string>, k: string) => (Object.hasOwn(r, k) ? r[k]! : miss())

export class Reader {
  #store: Store
  #bus: Bus
  #fail: (e: unknown) => void
  #live: (key: string) => unknown

  constructor(store: Store, bus: Bus, fail: (e: unknown) => void, live: (key: string) => unknown = () => undefined) {
    this.#store = store
    this.#bus = bus
    this.#fail = fail
    this.#live = live
  }

  me(c: Client) {
    this.#emit(c, 'me')
    return this.#store.me()
  }

  projects(c: Client) {
    this.#emit(c, 'projects')
    return open(this.#store, c)
  }

  featured(c: Client) {
    this.#emit(c, 'projects', 'featured')
    return featured(this.#store, c)
  }

  project(c: Client, slug: string) {
    this.#emit(c, 'projects', slug)
    return this.#project(c, slug)
  }

  asset(c: Client, slug: string, ...key: string[]) {
    this.#emit(c, 'projects', slug, ...key)
    this.#project(c, slug)
    return this.#store.path(`projects/${slug}`, key.join('/')) ?? miss()
  }

  repos(c: Client) {
    this.#emit(c, 'repos')
    return repos(this.#store, c)
  }

  file(c: Client, path: string) {
    const r = repos(this.#store, c)
      .filter((r) => path.startsWith(`${id(r)}/`))
      .sort((a, b) => id(b).length - id(a).length)[0]
    if (!r) return miss()
    this.#emit(c, 'repos', ...path.split('/'))
    return this.#store.path(`repos/${id(r)}`, path.slice(id(r).length + 1)) ?? miss()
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

  live(c: Client, key: string) {
    this.#emit(c, 'live', key)
    return this.#live(key) ?? miss()
  }

  #project(c: Client, slug: string) {
    return open(this.#store, c).find((p) => p.slug === slug) ?? miss()
  }

  #protocol(name: string) {
    return this.#store.protocols().find((p) => p.name === name) ?? miss()
  }

  #emit(c: Client, ...subject: string[]) {
    this.#bus.publish(event('read', subject, c.name)).catch(this.#fail)
  }
}
