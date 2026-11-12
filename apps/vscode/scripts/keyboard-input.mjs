/** Text entry for the isolated editor acceptance harness. */
const MAX_KEYBOARD_TEXT_LENGTH = 4096

/**
 * Type short fixtures through native keys and paste large fixtures through the composer.
 * @param harness Target-aware protocol and DOM operations for the test-owned Webview.
 * @param text Printable fixture text.
 * @returns Completion after the keys are released or the composer handles the paste.
 */
export async function typeText({ request, evaluate }, text) {
  if (text.length > MAX_KEYBOARD_TEXT_LENGTH) {
    const handled = await evaluate(`const input = root?.querySelector('[data-composer-input]');
      if (!input || input.getAttribute('contenteditable') !== 'true') throw new Error('Fixture composer is not editable');
      const clipboardData = new doc.defaultView.DataTransfer();
      clipboardData.setData('text/plain', ${JSON.stringify(text)});
      const event = new doc.defaultView.ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true });
      input.dispatchEvent(event);
      return event.defaultPrevented`)
    if (!handled) throw new Error('Composer did not handle the fixture paste')
    return
  }
  for (const character of text) {
    await request('Input.dispatchKeyEvent', { type: 'keyDown', key: character, text: character, modifiers: 0 })
    await request('Input.dispatchKeyEvent', { type: 'keyUp', key: character, modifiers: 0 })
  }
}
