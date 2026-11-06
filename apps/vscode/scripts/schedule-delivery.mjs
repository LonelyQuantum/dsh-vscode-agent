/** Assertions for one test-owned Schedule task, including non-delivery change notices. */
import { strict as assert } from 'node:assert'

/**
 * Match every Schedule message to one change notice or one durable delivery receipt.
 * @param events Persisted events from the synthetic Session.
 * @param expected Task identity, fixture prompt, and Host view/history responses.
 * @returns Stable identities and Host evidence to compare after a restart.
 */
export function assertReminderDelivery(events, { scheduleId, sessionId, prompt, finished, history }) {
  const scheduled = events.filter(event => event.type === 'user/message' && event.data.source.kind === 'schedule')
  const lines = event => event.data.content.filter(block => block.type === 'text').flatMap(block => block.text.split('\n'))
  const notices = scheduled.filter(event => lines(event)[0] === '[SCHEDULE CHANGE]')
  const deliveries = scheduled.filter(event => lines(event)[0] === '[SCHEDULE REMINDER]')
  assert.equal(scheduled.length, notices.length + deliveries.length, 'Unexpected Schedule message framing')
  assert.equal(notices.length, 1, 'Expected exactly one Host edit notice')
  assert.equal(deliveries.length, 1, 'Expected exactly one reminder delivery')
  for (const event of scheduled) {
    assert.deepEqual(lines(event).filter(line => line.startsWith('schedule_id_json: ')),
      [`schedule_id_json: ${JSON.stringify(scheduleId)}`], 'Schedule message belongs to a different task')
  }
  assert.equal(finished.id, scheduleId)
  assert.equal(finished.status, 'ended')
  const receipt = finished.lastDelivery
  assert.ok(receipt, 'The ended task has no delivery receipt')
  assert.equal(receipt.targetSessionId, sessionId)
  assert.equal(deliveries[0].data.id, receipt.messageId, 'Reminder message does not match its receipt')
  assert.notEqual(notices[0].data.id, receipt.messageId, 'The change notice reused the delivery identity')
  assert.deepEqual(lines(deliveries[0]).filter(line => line.startsWith('occurrence_at: ')),
    [`occurrence_at: ${receipt.scheduledAt}`], 'Reminder occurrence does not match its receipt')
  assert.equal(history.id, scheduleId)
  assert.deepEqual(history.records, [{ ...receipt, prompt }], 'Expected one saved delivery matching the receipt')
  assert.equal(history.earlierRecordsUnavailable, false)
  assert.equal(history.earlierRecordsPruned, false)
  assert.equal(history.nextBefore, undefined)
  return { noticeId: notices[0].data.id, deliveryId: deliveries[0].data.id, receipt, history }
}
