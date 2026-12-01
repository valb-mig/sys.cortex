import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filter, line } from '../src/infra/cli/tail.ts'

test('filter turns words into a subject and everything under it', () => {
  assert.deepEqual(filter([]), ['cortex.>'])
  assert.deepEqual(filter(['live']), ['cortex.live', 'cortex.live.>'])
  assert.deepEqual(filter(['read', 'projects/social.grid']), ['cortex.read.projects.social_grid', 'cortex.read.projects.social_grid.>'])
})

test('line shows time, type, subject, client and a short summary', () => {
  const base = { id: '1', time: '2026-12-01T14:37:11.000Z', subject: ['music'] }
  const live = line({ ...base, type: 'live', client: 'machine', data: { state: 'playing', title: 'Sextape', artist: 'PinkPantheress' } })
  assert.match(live, /^\d{2}:\d{2}:\d{2} live {6}music {14}machine {4}playing · Sextape · PinkPantheress$/)
  assert.match(line({ ...base, type: 'published', subject: ['public'] }), /published public$/)
  assert.match(line({ ...base, type: 'changed', data: { x: 'y'.repeat(100) } }), /…$/)
})
