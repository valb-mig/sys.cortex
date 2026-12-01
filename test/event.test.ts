import assert from 'node:assert/strict'
import { test } from 'node:test'
import { event, topic } from '../src/core/event.ts'

test('topic escapes dots so each subject part stays one token', () => {
  assert.equal(topic(event('read', ['projects', 'social.grid'])), 'cortex.read.projects.social_grid')
  assert.equal(topic(event('read', ['projects', 'alpha', 'shots', '01-Home.png'])), 'cortex.read.projects.alpha.shots.01-home_png')
  assert.equal(topic(event('published', ['public'])), 'cortex.published.public')
})

test('event carries client only when given', () => {
  assert.equal(event('changed', ['me']).client, undefined)
  assert.equal(event('read', ['me'], 'site').client, 'site')
})
