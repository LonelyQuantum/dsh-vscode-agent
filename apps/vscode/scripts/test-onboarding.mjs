/** Fake credentials enter only native password controls; model requests use a loopback fixture. */
import { strict as assert } from 'node:assert'
import { glob, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Configure an empty shared home through the product command and complete a Webview turn.
 * @param tools Isolated editor, local mock provider and test-owned home.
 * @returns Completion after native setup, durable transcript and key rotation agree.
 */
export async function runOnboardingCheck({ browser, root, evaluate, request, waitFor, readIfPresent, endpoint, provider, home }) {
  const downloadBytes = Buffer.from('Original file bytes\r\n\u6587\u4ef6\u4e0b\u8f7d\u9a8c\u6536\n', 'utf8')
  await writeFile(join(root, 'workspace/menu-download.txt'), downloadBytes, { flag: 'wx' })
  const page = await waitFor(() => browser.contexts()[0].pages().find(page => page.url().includes('workbench')))
  const widget = page.locator('.quick-input-widget:visible')
  const pick = async (title, label) => {
    await waitFor(async () => await widget.count() === 1 && (await widget.innerText()).includes(title))
    await widget.locator('.monaco-list-row').filter({ hasText: label }).first().click()
  }
  const input = async (title, value, password = false) => {
    await waitFor(async () => await widget.count() === 1 && (await widget.innerText()).includes(title))
    const field = widget.locator('input').first()
    assert.equal(await field.getAttribute('type'), password ? 'password' : 'text')
    await field.fill(value)
    await field.press('Enter')
  }
  const key = 'fixture-only-editor-key'
  const configure = async (value, rotating) => {
    assert.equal(await evaluate('return [...root.querySelectorAll("footer button")].some(button => /API settings|API 配置/.test(button.textContent))'), false)
    const configureButton = page.getByRole('button', { name: /^(DSH: )?Configure API$/ })
    await waitFor(async () => await configureButton.count() === 1 && await configureButton.isVisible())
    await configureButton.click()
    await pick('API configuration source', 'Configure a shared provider')
    await pick('Shared provider', 'DeepSeek')
    await input('API endpoint', endpoint)
    await input(rotating ? 'New API key' : 'API key', value, true)
    await pick('Model for new conversations', 'DeepSeek-V4.1-Flash')
    await pick('Save shared provider settings?', 'Save')
    await evaluate('doc.defaultView.__DSH_ONBOARDING_RECONNECT__ = true')
    await page.getByRole('button', { name: 'Reconnect DSH', exact: true }).click()
    await waitFor(() => evaluate('return !doc.defaultView.__DSH_ONBOARDING_RECONNECT__ && !!root?.querySelector("[data-composer-input]") && !!doc.defaultView.__DSH_VSCODE__?.lastSession()'))
  }
  await configure(key, false)
  assert.equal(provider.requests.length, 0, 'Saving settings must not test a model endpoint')
  const credentials = await readFile(join(home, '.credentials.yaml'), 'utf8')
  assert.ok(credentials.includes(key))
  const patch = await readFile(join(home, 'profiles/desktop/cordis.patch.yml'), 'utf8')
  assert.equal(/^\s+models:/m.test(patch), false, 'Selecting a declared model must not replace its capabilities')
  assert.ok(patch.includes(endpoint))
  assert.equal(patch.includes(key), false)
  const body = await evaluate('return { html: doc.documentElement.outerHTML, state: doc.defaultView.__DSH_VSCODE__?.lastSession() }')
  assert.equal(JSON.stringify(body).includes(key), false)
  await writeFile(join(root, 'reload'), 'requested')
  await waitFor(() => readIfPresent(join(root, 'reloaded')))
  await waitFor(() => evaluate('return !!root?.querySelector("[data-composer-input]")'))
  const send = async marker => {
    const before = await waitFor(() => evaluate(`
      if (root?.querySelector('[data-composer-input]')?.getAttribute('contenteditable') !== 'true'
        || root.querySelector('[data-streaming=true]')) return null
      return { completions: root.innerText.split('NATIVE_ONBOARDING_DONE').length - 1 }
    `))
    const previousRequests = provider.requests.length
    await evaluate('root.querySelector("[data-composer-input]").focus()')
    await request('Input.insertText', { text: marker })
    await request('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    await request('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
    try {
      await waitFor(async () => provider.requests.slice(previousRequests).some(row => row.outcome === 'completed') && await evaluate(`return root
        && [...root.querySelectorAll('[data-user-message]')].some(node => node.textContent.includes(${JSON.stringify(marker)}))
        && root.innerText.split('NATIVE_ONBOARDING_DONE').length - 1 > ${before.completions}
        && !root.querySelector('[data-streaming=true]')`))
    } catch (error) {
      const view = await evaluate(`return { text: root?.innerText, session: doc.defaultView.__DSH_VSCODE__?.lastSession(),
        input: root?.querySelector('[data-composer-input]')?.outerHTML, active: doc.activeElement?.outerHTML }`)
      await writeFile(new URL('../lib/onboarding-failure.json', import.meta.url), JSON.stringify({ marker, previousRequests,
        requests: provider.requests.map(row => ({ model: row.body?.model, outcome: row.outcome, chunksSent: row.chunksSent,
          rotated: row.headers['x-api-key'] === 'fixture-only-editor-rotated-key' })), view }, null, 2))
      throw error
    }
  }
  await send('Native onboarding first turn')
  assert.equal(provider.requests.at(-1)?.body?.model, 'deepseek-flash')
  assert.equal(provider.requests.at(-1)?.headers['x-api-key'], key)
  await checkFileDownload({ browser, root, evaluate, request, waitFor }, downloadBytes)
  await configure('fixture-only-editor-rotated-key', true)
  await send('Native onboarding rotated turn')
  assert.equal(provider.requests.at(-1)?.body?.model, 'deepseek-flash')
  assert.equal(provider.requests.at(-1)?.headers['x-api-key'], 'fixture-only-editor-rotated-key')
  const { readSessionLog } = await import('../lib/session-log.mjs')
  let submitted = 0
  for await (const file of glob('sessions/**/*.jsonl.zstd', { cwd: home })) {
    const events = await readSessionLog(join(home, file))
    assert.equal(JSON.stringify(events).includes(key), false)
    assert.equal(JSON.stringify(events).includes('fixture-only-editor-rotated-key'), false)
    submitted += events.filter(row => row.type === 'user/message' && JSON.stringify(row.data).includes('Native onboarding')).length
  }
  assert.equal(submitted, 2)
  console.log('VSCODE_NATIVE_SHARED_ONBOARDING_OK')
}

/** Check the actual file-menu download into this isolated editor's temporary directory. */
async function checkFileDownload({ browser, root, evaluate, request, waitFor }, expected) {
  const directory = join(root, 'downloads')
  await mkdir(directory)
  const cdp = await browser.newBrowserCDPSession()
  let configured = false
  let phase = 'configure temporary download directory'
  try {
    // Electron's Webview context is the default, not an addressable Browser context.
    // This connection belongs solely to the test-owned editor process.
    await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: directory })
    configured = true
    const point = selector => evaluate(`const item = ${selector};
      if (!item || item.disabled || item.getAttribute('aria-disabled') === 'true') return null;
      item.scrollIntoView({ block: 'nearest' });
      const box = item.getBoundingClientRect();
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (!item.contains(doc.elementFromPoint(x, y))) return null;
      const offset = doc === document ? undefined : doc.defaultView.frameElement?.getBoundingClientRect();
      return { x: x + (offset?.x ?? 0), y: y + (offset?.y ?? 0) }`)
    const click = async (location, button) => {
      await request('Input.dispatchMouseEvent', { type: 'mousePressed', button, clickCount: 1, ...location })
      await request('Input.dispatchMouseEvent', { type: 'mouseReleased', button, clickCount: 1, ...location })
    }
    phase = 'open the file context menu'
    await click(await waitFor(() => point('[...root.querySelectorAll("button")].find(item => item.textContent.trim() === "Download fixture")')), 'right')
    await waitFor(() => point('[...doc.querySelectorAll("[role=menuitem]")].find(item => item.textContent.trim() === "Download")'))
    phase = 'dismiss the context menu with Escape'
    await request('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await request('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 })
    await waitFor(() => evaluate('return !doc.querySelector("[role=menu]")'))
    phase = 'reopen the file context menu'
    await click(await waitFor(() => point('[...root.querySelectorAll("button")].find(item => item.textContent.trim() === "Download fixture")')), 'right')
    phase = 'select the Download menu item'
    await click(await waitFor(() => point('[...doc.querySelectorAll("[role=menuitem]")].find(item => item.textContent.trim() === "Download")')), 'left')
    phase = 'verify the completed file on disk'
    const downloaded = await waitFor(async () => {
      try { return await readFile(join(directory, 'menu-download.txt')) }
      catch (error) { if (error.code !== 'ENOENT') throw error }
    })
    assert.deepEqual(downloaded, expected)
    assert.deepEqual(await readdir(directory), ['menu-download.txt'], 'One action must finish one file without partial downloads')
    console.log('VSCODE_FILE_MENU_DOWNLOAD_OK')
  } catch (error) {
    throw new Error(`File-menu download check failed: ${phase}`, { cause: error })
  } finally {
    // The outer harness awaits editor shutdown before removing any incomplete downloads.
    try { if (configured) await cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' }) }
    finally { await cdp.detach() }
  }
}
