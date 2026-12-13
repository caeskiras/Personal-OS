import test from 'node:test'
import assert from 'node:assert/strict'
import { focusDelta } from '../lib/mobile-viewport.mjs'

const field = (top, height = 42) => ({ top, bottom: top + height, height })

test('visible inputs stay still while typing and switching to a nearby field', () => {
  assert.equal(focusDelta(field(168), 83, 370), 0)
  assert.equal(focusDelta(field(282), 83, 370), 0)
})

test('move in either direction relative to the visible form, including its header', () => {
  for (const y of [20, 85, 321, 514]) {
    const dy = focusDelta(field(y), 83, 357)
    assert.equal(y + 21 - dy, 220)
  }
})

test('long editors can use the caret rectangle and very short viewports remain safe', () => {
  assert.equal(focusDelta(field(400, 20), 90, 280), 225)
  assert.equal(focusDelta(field(60, 120), 90, 180), -30)
  assert.equal(focusDelta(field(55), 70, 70), 0)
})
