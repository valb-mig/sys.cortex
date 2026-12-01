import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Live } from '../src/app/live.ts'
import { event, type Event } from '../src/core/event.ts'
import { Fault } from '../src/core/fault.ts'
import { music } from '../src/core/live.ts'
import { Memory } from '../src/infra/bus/memory.ts'
import { until } from './kit.ts'

const AT = '2026-12-01T12:00:00.000Z'
const SONG = {
  state: 'playing',
  title: 'Enter Sandman',
  artist: 'Metallica',
  cover: 'https://yt3.googleusercontent.com/abc=w544-h544-l90-rj',
  url: 'https://music.youtube.com/watch?v=CHIWNDAwTqQ',
  ms: 332000,
  pos: 1000,
}

const said = (data: unknown): Event => ({ ...event('live', ['music'], 'machine'), time: AT, data })

test('music keeps known fields and stamps the event time', () => {
  assert.deepEqual(music({ ...SONG, extra: 'x' }, AT), { ...SONG, at: AT })
  assert.deepEqual(music({ state: 'stopped', title: 'x' }, AT), { state: 'stopped', title: 'x', at: AT })
})

test('music refuses anything a public page should not show', () => {
  const bad = (d: unknown, k: string) => assert.throws(() => music(d, AT), (e: Fault) => e.code === 'invalid' && e.message === `music.${k}`)
  bad(null, 'data')
  bad({ ...SONG, state: 'loud' }, 'state')
  bad({ ...SONG, title: '' }, 'title')
  bad({ ...SONG, title: 'x'.repeat(201) }, 'title')
  bad({ ...SONG, cover: 'http://yt3.googleusercontent.com/a' }, 'cover')
  bad({ ...SONG, cover: 'https://evil.test/googleusercontent.com/a' }, 'cover')
  bad({ ...SONG, cover: 'https://yt3.googleusercontent.com/a" onerror="x' }, 'cover')
  bad({ ...SONG, url: 'https://music.youtube.com.evil.test/watch?v=CHIWNDAwTqQ' }, 'url')
  bad({ ...SONG, url: 'javascript:alert(1)' }, 'url')
  bad({ ...SONG, ms: -1 }, 'ms')
  bad({ ...SONG, pos: 1.5 }, 'pos')
})

test('live sends only changes and announces each send', async () => {
  const bus = new Memory()
  const sent: unknown[] = []
  const live = new Live({ put: async (_, v) => void sent.push(v) }, bus, () => {})
  live.take(said(SONG))
  live.take(said({ ...SONG, pos: 9000 }))
  await until(() => bus.seen.length === 1)
  live.take(said({ ...SONG, state: 'paused' }))
  await until(() => bus.seen.length === 2)
  assert.deepEqual(
    sent.map((m) => (m as { state: string }).state),
    ['playing', 'paused'],
  )
  assert.deepEqual(bus.seen.map((e) => e.subject.join('/')), ['live/music', 'live/music'])
  assert.equal(live.get('music')?.state, 'paused')
  assert.equal(live.get('weather'), undefined)
})

test('live ignores other subjects and keeps state when no sink is set', () => {
  const live = new Live(undefined, new Memory(), () => {})
  live.take({ ...said(SONG), subject: ['weather'] })
  assert.equal(live.get('music'), undefined)
  live.take(said(SONG))
  assert.equal(live.get('music')?.title, 'Enter Sandman')
})

test('live retries a failing sink with the latest state', async () => {
  const errors: unknown[] = []
  const sent: string[] = []
  let down = true
  const live = new Live(
    {
      put: async (_, v) => {
        if (down) throw new Error('offline')
        sent.push((v as { state: string }).state)
      },
    },
    new Memory(),
    (e) => errors.push(e),
    [10],
  )
  try {
    live.take(said(SONG))
    await until(() => errors.length > 0)
    live.take(said({ ...SONG, state: 'paused' }))
    down = false
    await until(() => sent.length > 0)
    assert.equal(sent.at(-1), 'paused')
  } finally {
    live.stop()
  }
})

test('bus listeners get live events through the memory bus', async () => {
  const bus = new Memory()
  const live = new Live(undefined, bus, () => {})
  const errors: unknown[] = []
  const stop = await bus.listen('cortex.live.>', (e) => live.take(e), (e) => errors.push(e))
  await bus.publish(said(SONG))
  await bus.publish(said({ state: 'loud' }))
  await bus.publish(event('read', ['live', 'music']))
  stop()
  assert.equal(live.get('music')?.title, 'Enter Sandman')
  assert.equal(errors.length, 1)
})
