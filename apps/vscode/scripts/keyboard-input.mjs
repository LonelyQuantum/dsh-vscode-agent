/** Native text entry for the isolated editor acceptance harness. */

/**
 * Deliver each fixture character through keydown and keyup before the next character.
 * @param request CDP transport attached to the test-owned Webview.
 * @param text Printable fixture text.
 * @returns Completion after every key has been released.
 */
export async function typeText(request, text) {
  for (const character of text) {
    await request('Input.dispatchKeyEvent', { type: 'keyDown', key: character, text: character, modifiers: 0 })
    await request('Input.dispatchKeyEvent', { type: 'keyUp', key: character, modifiers: 0 })
  }
}