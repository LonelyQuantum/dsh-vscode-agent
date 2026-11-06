/** Fixture entry emits key transitions for every Unicode character. */
import { strict as assert } from 'node:assert'
import { it } from 'node:test'
import { typeText } from './keyboard-input.mjs'

it('releases each printable key before typing the next character', async () => {
  const events = []
  await typeText(async (method, event) => { events.push({ method, ...event }) }, 'A中🙂')
  assert.deepEqual(events, [...'A中🙂'].flatMap(key => [
    { method: 'Input.dispatchKeyEvent', type: 'keyDown', key, text: key, modifiers: 0 },
    { method: 'Input.dispatchKeyEvent', type: 'keyUp', key, modifiers: 0 },
  ]))
})

it('leaves an empty fixture write-free', async () => {
  await typeText(async () => { assert.fail('Empty text must send no input') }, '')
})