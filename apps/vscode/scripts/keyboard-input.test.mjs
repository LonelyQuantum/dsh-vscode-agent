/** Fixture entry retains native key transitions and bounds protocol traffic for large drafts. */
import { strict as assert } from 'node:assert'
import { it } from 'node:test'
import { typeText } from './keyboard-input.mjs'

it('keeps Unicode characters intact around the middle text commit', async () => {
  const events = []
  await typeText(async (method, event) => { events.push({ method, ...event }) }, 'A\u4e2d\u{1f642}')
  assert.deepEqual(events, [
    { method: 'Input.dispatchKeyEvent', type: 'keyDown', key: 'A', text: 'A', modifiers: 0 },
    { method: 'Input.dispatchKeyEvent', type: 'keyUp', key: 'A', modifiers: 0 },
    { method: 'Input.insertText', text: '\u4e2d' },
    { method: 'Input.dispatchKeyEvent', type: 'keyDown', key: '\u{1f642}', text: '\u{1f642}', modifiers: 0 },
    { method: 'Input.dispatchKeyEvent', type: 'keyUp', key: '\u{1f642}', modifiers: 0 },
  ])
})

it('types two Unicode characters without an empty middle commit', async () => {
  const events = []
  await typeText(async (method, event) => { events.push({ method, ...event }) }, '\u{1f642}\u4e2d')
  assert.deepEqual(events, ['\u{1f642}', '\u4e2d'].flatMap(key => [
    { method: 'Input.dispatchKeyEvent', type: 'keyDown', key, text: key, modifiers: 0 },
    { method: 'Input.dispatchKeyEvent', type: 'keyUp', key, modifiers: 0 },
  ]))
})

it('releases a single character without an empty commit', async () => {
  const events = []
  await typeText(async (method, event) => { events.push({ method, ...event }) }, 'A')
  assert.deepEqual(events, [
    { method: 'Input.dispatchKeyEvent', type: 'keyDown', key: 'A', text: 'A', modifiers: 0 },
    { method: 'Input.dispatchKeyEvent', type: 'keyUp', key: 'A', modifiers: 0 },
  ])
})

it('leaves an empty fixture write-free', async () => {
  await typeText(async () => { assert.fail('Empty text must send no input') }, '')
})

it('bounds a large draft to five protocol calls', async () => {
  const text = 'Large fixture\n'.repeat(12_000)
  const events = []
  await typeText(async (method, event) => { events.push({ method, ...event }) }, text)
  assert.equal(events.length, 5)
  assert.deepEqual(events[2], { method: 'Input.insertText', text: text.slice(1, -1) })
})
