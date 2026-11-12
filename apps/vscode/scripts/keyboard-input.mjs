/** Text entry for the isolated editor acceptance harness. */

/**
 * Use native keys at both ends so selection and composition handlers finish before the next gesture.
 * @param request CDP transport attached to the test-owned Webview.
 * @param text Printable fixture text, committed in at most five protocol calls.
 * @returns Completion after the final printable key has been released.
 */
export async function typeText(request, text) {
  const characters = [...text]
  const first = characters[0]
  if (first === undefined) return
  await request('Input.dispatchKeyEvent', { type: 'keyDown', key: first, text: first, modifiers: 0 })
  await request('Input.dispatchKeyEvent', { type: 'keyUp', key: first, modifiers: 0 })
  if (characters.length === 1) return
  const last = characters.at(-1)
  const middle = text.slice(first.length, text.length - last.length)
  if (middle.length > 0) await request('Input.insertText', { text: middle })
  await request('Input.dispatchKeyEvent', { type: 'keyDown', key: last, text: last, modifiers: 0 })
  await request('Input.dispatchKeyEvent', { type: 'keyUp', key: last, modifiers: 0 })
}
