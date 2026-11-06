/** Change notices must not mask duplicate or mismatched reminder deliveries. */
import { strict as assert } from 'node:assert'
import { it } from 'node:test'
import { assertReminderDelivery } from './schedule-delivery.mjs'

function fixture() {
  const receipt = { scheduledAt: '2026-11-04T00:00:05.000Z', deliveredAt: '2026-11-04T00:00:05.100Z',
    messageId: 'delivered-message', targetSessionId: 'test-session' }
  const message = (id, text) => ({ type: 'user/message', data: { id, source: { kind: 'schedule' }, content: [{ type: 'text', text }] } })
  return {
    events: [message('change-message', '[SCHEDULE CHANGE]\nschedule_id_json: "test-task"'),
      message(receipt.messageId, `[SCHEDULE REMINDER]\nschedule_id_json: "test-task"\noccurrence_at: ${receipt.scheduledAt}`)],
    expected: { scheduleId: 'test-task', sessionId: 'test-session', prompt: 'Fixture prompt',
      finished: { id: 'test-task', status: 'ended', lastDelivery: receipt },
      history: { id: 'test-task', records: [{ ...receipt, prompt: 'Fixture prompt' }],
        earlierRecordsUnavailable: false, earlierRecordsPruned: false } },
  }
}

it('accepts one change notice plus one matching reminder and retains their identities', () => {
  const { events, expected } = fixture()
  const observed = assertReminderDelivery(events, expected)
  assert.equal(observed.noticeId, 'change-message')
  assert.equal(observed.deliveryId, 'delivered-message')
  assert.deepEqual(assertReminderDelivery(structuredClone(events), structuredClone(expected)), observed)
})

it('rejects a second delivery with a different message id even when the receipt matches the first', () => {
  const { events, expected } = fixture()
  events.push({ ...events[1], data: { ...events[1].data, id: 'duplicate-delivery' } })
  assert.throws(() => assertReminderDelivery(events, expected), /exactly one reminder delivery/)
})

it('rejects an unknown Schedule message instead of silently excluding it', () => {
  const { events, expected } = fixture()
  events.push({ ...events[0], data: { ...events[0].data, content: [{ type: 'text', text: '[UNKNOWN SCHEDULE FRAME]' }] } })
  assert.throws(() => assertReminderDelivery(events, expected), /Unexpected Schedule message framing/)
})

it('rejects a receipt pointing to a different message', () => {
  const { events, expected } = fixture()
  expected.finished.lastDelivery.messageId = 'another-message'
  assert.throws(() => assertReminderDelivery(events, expected), /does not match its receipt/)
})

it('rejects a change notice for another task', () => {
  const { events, expected } = fixture()
  events[0].data.content[0].text = '[SCHEDULE CHANGE]\nschedule_id_json: "other-task"'
  assert.throws(() => assertReminderDelivery(events, expected), /different task/)
})

it('rejects a delivery with a different occurrence', () => {
  const { events, expected } = fixture()
  events[1].data.content[0].text = events[1].data.content[0].text.replace('00:00:05.000Z', '00:00:06.000Z')
  assert.throws(() => assertReminderDelivery(events, expected), /occurrence does not match/)
})

it('rejects a receipt targeting a different Session', () => {
  const { events, expected } = fixture()
  expected.finished.lastDelivery.targetSessionId = 'other-session'
  assert.throws(() => assertReminderDelivery(events, expected))
})

it('rejects duplicate records in the Host delivery history', () => {
  const { events, expected } = fixture()
  expected.history.records.push({ ...expected.history.records[0], messageId: 'second-receipt' })
  assert.throws(() => assertReminderDelivery(events, expected), /one saved delivery/)
})
