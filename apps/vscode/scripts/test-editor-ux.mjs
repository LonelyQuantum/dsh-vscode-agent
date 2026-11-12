/** Native editor key dispatch and Webview focus qualification without a model request. */
import { typeText } from './keyboard-input.mjs'
import { strict as assert } from 'node:assert'

/**
 * Check keyboard routing against the shared composer mounted in a real VS Code Webview.
 * @param harness CDP operations and bounded readiness polling for the test-owned window.
 * @returns Completion after the draft and focus checks pass.
 */
export async function runEditorUxCheck({ evaluate, request, waitFor }) {
  const key = async (key, modifiers = 0, text) => {
    const code = key === 'Enter' ? 13 : 27
    await request('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code,
      modifiers, ...(text === undefined ? {} : { text, unmodifiedText: text }) })
    await request('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key, windowsVirtualKeyCode: code, modifiers })
  }
  await waitFor(() => evaluate(`return !!doc.defaultView.__DSH_VSCODE__.lastSession()
    && root.querySelector('nav[aria-label="All conversations"]')
    && root.querySelector('[data-composer-input]')?.getAttribute('contenteditable') === 'true'`))
  await evaluate('root.querySelector("[data-composer-input]").focus()')
  await typeText({ request, evaluate }, 'editor draft')
  const markup = await evaluate('return root.querySelector("[data-composer-input]").innerHTML')
  for (const modifiers of [1, 3, 5, 6, 10, 12]) {
    await key('Enter', modifiers)
    assert.equal(await evaluate('return root.querySelector("[data-composer-input]").innerHTML'), markup)
  }
  await key('Enter', 8, '\r')
  await typeText({ request, evaluate }, 'second line')
  const draft = await evaluate('return root.querySelector("[data-composer-input]").innerText')
  assert.equal(draft, 'editor draft\nsecond line')
  await evaluate(`root.querySelector('[data-composer-input]').dispatchEvent(new doc.defaultView.KeyboardEvent('keydown',
    { key: 'Enter', code: 'Enter', bubbles: true, isComposing: true }))`)
  assert.equal(await evaluate('return root.querySelector("[data-composer-input]").innerText'), draft)
  assert.equal(await evaluate('return [...root.querySelectorAll("button")].some(button => ["History", "New conversation", "Attach file"].includes(button.textContent))'), false)
  await evaluate(`root.querySelector('[aria-label="Add files or run commands"]').click()`)
  // The shell opens with pending groups; File follows the asynchronous Host command catalog.
  await waitFor(() => evaluate(`return [...doc.querySelectorAll('[data-trigger-menu] [role=option]')]
    .some(node => node.textContent.trim() === 'File')`))
  const menuHit = await evaluate(`const item = [...doc.querySelectorAll('[role=option]')].find(node => node.textContent.trim() === 'File');
    if (!item) return { accessible: false, options: [...doc.querySelectorAll('[data-trigger-menu] [role=option]')].map(node => node.textContent) };
    const box = item.getBoundingClientRect();
    const hit = doc.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return { accessible: item.contains(hit), box: box.toJSON(), viewport: [doc.defaultView.innerWidth, doc.defaultView.innerHeight],
      hit: hit && { tag: hit.tagName, role: hit.getAttribute('role'), text: hit.textContent.slice(0, 160) } }`)
  assert.equal(menuHit.accessible, true, JSON.stringify(menuHit))
  await key('Escape')
  await waitFor(() => evaluate('return !doc.querySelector("[data-trigger-menu]")'))
  assert.equal(await evaluate('return root.querySelector("[data-composer-input]").innerText'), draft)
  assert.equal(await evaluate('return root.querySelectorAll("[data-user-message]").length'), 0)
  await evaluate('[...root.querySelectorAll("button")].find(button => button.textContent === "Attach selection").click()')
  await waitFor(() => evaluate('return root.querySelectorAll("[data-composer-chip=editor-context]").length === 1\n'
    + '&& root.querySelector("[data-composer-input]") === doc.activeElement'))
  assert.equal(await evaluate('return root.querySelectorAll("[data-composer-chip=editor-context]").length'), 1)
  // This isolated window closes after the check. Holding its timers keeps Lexical's
  // handled-selection guard armed across the delete/next-input boundary.
  await request('Emulation.setVirtualTimePolicy', { policy: 'pause' })
  await request('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 })
  await request('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: 2 })
  await request('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
  await request('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 })
  assert.equal(await evaluate('return root.querySelector("[data-composer-input]").textContent'), '')
  await typeText({ request, evaluate }, 'Typed after deletion')
  assert.equal(await evaluate('return root.querySelector("[data-composer-input]").textContent'), 'Typed after deletion')
  console.log('VSCODE_TYPED_INPUT_AFTER_DELETE_OK')
  console.log('VSCODE_EDITOR_UX_OK ' + JSON.stringify({ keyboard: true, conversationList: true, fileMenu: true, captureFocus: true, submitted: 0 }))
}
