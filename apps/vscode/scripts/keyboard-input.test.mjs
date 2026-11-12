/** Fixture input preserves native typing and admits complete large pastes. */
import { strict as assert } from 'node:assert'
import { it } from 'node:test'
import { typeText } from './keyboard-input.mjs'

it('releases each printable Unicode key before typing the next', async () => {
  const events = []
  const request = async (method, event) => { events.push({ method, ...event }) }
  await typeText({ request }, 'A\u4e2d\u{1f642}')
  assert.deepEqual(events, [...'A\u4e2d\u{1f642}'].flatMap(key => [
    { method: 'Input.dispatchKeyEvent', type: 'keyDown', key, text: key, modifiers: 0 },
    { method: 'Input.dispatchKeyEvent', type: 'keyUp', key, modifiers: 0 },
  ]))
})

it('leaves an empty fixture write-free', async () => {
  await typeText({ request: async () => { assert.fail('Empty text must send no input') } }, '')
})

function pasteFixture(handled = true) {
  let pasted
  let evaluations = 0
  class Transfer {
    setData(type, text) { assert.equal(type, 'text/plain'); this.text = text }
    getData(type) { assert.equal(type, 'text/plain'); return this.text }
  }
  class Paste {
    constructor(type, options) {
      assert.equal(type, 'paste')
      Object.assign(this, options)
      this.defaultPrevented = false
    }
    preventDefault() { this.defaultPrevented = true }
  }
  const input = { getAttribute: () => 'true', dispatchEvent: event => {
    pasted = event.clipboardData.getData('text/plain')
    if (handled) event.preventDefault()
  } }
  const evaluate = async body => {
    evaluations++
    return new Function('root', 'doc', body)({ querySelector: () => input }, { defaultView: { DataTransfer: Transfer, ClipboardEvent: Paste } })
  }
  return { evaluate, pasted: () => pasted, evaluations: () => evaluations }
}

it('pastes complete large Unicode and multiline drafts with one DOM operation', async () => {
  const text = 'Large fixture\n\u4e2d\u{1f642}\n'.repeat(12_000)
  const fixture = pasteFixture()
  let protocolCalls = 0
  await typeText({ request: async () => { protocolCalls++ }, evaluate: fixture.evaluate }, text)
  assert.equal(protocolCalls, 0)
  assert.equal(fixture.evaluations(), 1)
  assert.equal(fixture.pasted(), text)
})

it('reports an unhandled large paste', async () => {
  const fixture = pasteFixture(false)
  await assert.rejects(typeText({ evaluate: fixture.evaluate }, 'fixture'.repeat(1000)), /did not handle the fixture paste/)
})

it('keeps short fixtures on the keyboard when a paste evaluator is available', async () => {
  const calls = []
  await typeText({ request: async (method, event) => { calls.push({ method, ...event }) },
    evaluate: async () => { assert.fail('Short fixtures must exercise native keys') } }, 'A')
  assert.equal(calls.length, 2)
})
