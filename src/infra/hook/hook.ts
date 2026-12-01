import { Fault } from '../../core/fault.ts'
import type { Sink } from '../../core/port.ts'

export class Hook implements Sink {
  #url: string
  #token: string

  constructor(url: string, token: string) {
    this.#url = url
    this.#token = token
  }

  async put(key: string, value: unknown) {
    const r = await fetch(`${this.#url}/${key}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${this.#token}`, 'content-type': 'application/json' },
      body: JSON.stringify(value),
      signal: AbortSignal.timeout(10_000),
    })
    if (r.ok) return
    if (r.status >= 500 || r.status === 429) throw new Error(`${this.#url}/${key} answered ${r.status}`)
    throw new Fault('invalid', `${this.#url}/${key} refused with ${r.status}`)
  }
}
