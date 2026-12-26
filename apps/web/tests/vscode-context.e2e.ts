/** The real Web composition mounts the editor layout and shared reference composer without model credentials. */
import { fileURLToPath } from 'node:url'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import { parseRemoteStreamClientMessage, parseRemoteStreamServerMessage } from '@deepseek-ai/dsh-api-gateway/stream-protocol'
import { compareOrRefreshGolden, fixtureUserPrompts, launchWebScaffold, seedSession, webSnapshotMode } from './scaffold.ts'
import { writeComposerDraft } from './support.ts'

it('retains claimed commands and editor captures through a Host release notice and page reload', async (context) => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('../../../packages/bundle/vscode-app/cordis.patch.yml', import.meta.url)),
  })
  context.onTestFinished(() => scaffold.close())
  const browser = await chromium.launch(process.env.DSH_VSCODE_TEST_BROWSER === 'msedge' ? { channel: 'msedge' } : {})
  const page = await browser.newPage({ viewport: { width: 390, height: 900 }, locale: 'en-US' })
  context.onTestFinished(() => browser.close())
  // Keep the real baseline and other logical streams. Announce a new build only after the draft is focused.
  let announce: (() => void) | undefined
  await page.routeWebSocket('**/api/remote.mux', (socket) => {
    const server = socket.connectToServer()
    let pluginStream: string | undefined
    socket.onMessage((message) => {
      const frame = parseRemoteStreamClientMessage(String(message))
      if (frame.type === 'open' && frame.endpoint === 'pluginEvents/follow') pluginStream = frame.streamId
      server.send(message)
    })
    server.onMessage((message) => {
      const frame = parseRemoteStreamServerMessage(String(message))
      socket.send(message)
      if (frame.type !== 'item' || frame.streamId !== pluginStream) return
      const graph = scaffold.ctx.clientModules.graph()
      announce = () => socket.send(JSON.stringify({ ...frame, value: { type: 'graph',
        graph: { ...graph, release: { version: graph.release?.version ?? 'fixture', commit: 'fixture-next-build' },
          entries: [] } } }))
    })
  })
  await page.addInitScript((workspace) => {
    Reflect.set(globalThis, '__DSH_VSCODE__', { workspace: () => workspace,
      capture: async () => ({ label: 'context.ts · v7*', text: 'UNSENT_EDITOR_CAPTURE' }),
      reload: () => { location.reload() }, preview: () => {}, configure: () => {}, selected: () => {},
      lastSession: () => undefined, ready: () => {}, openFile: () => {}, openChanges: () => {},
    })
  }, scaffold.workspaceCwd)
  await page.goto(scaffold.authenticatedUrl)
  const root = page.locator('[data-vscode-conversation]')
  const input = root.locator('[data-composer-input][contenteditable="true"]').first()
  await input.waitFor()
  await expect.poll(() => announce, { timeout: 15_000 }).toBeTypeOf('function')
  await writeComposerDraft(page, input, '/')
  await page.getByRole('option', { name: 'Goal Set or view the goal for a long-running task', exact: true }).click()
  await input.press('End')
  await page.keyboard.insertText('unsent objective')
  await input.press(process.platform === 'darwin' ? 'Meta+ArrowUp' : 'Control+Home')
  await root.getByRole('button', { name: 'Attach selection', exact: true }).click()
  await page.getByText('Place the composer caret after the command label, then attach the context again.', { exact: true }).waitFor()
  expect(await input.locator('[data-composer-command]').textContent()).toBe('/goal')
  expect(await input.locator('[data-composer-chip="editor-context"]').count()).toBe(0)
  await input.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End')
  await expect.poll(() => input.evaluate((element) => {
    const selection = window.getSelection()
    if (selection?.focusNode === null || selection === null) return false
    const range = document.createRange()
    range.selectNodeContents(element)
    range.setEnd(selection.focusNode, selection.focusOffset)
    return range.toString() === element.textContent
  })).toBe(true)
  await root.getByRole('button', { name: 'Attach selection', exact: true }).click()
  await input.locator('[data-composer-chip="editor-context"]').waitFor()
  const before = await input.innerText()
  await input.focus()
  announce!()
  const notice = page.getByRole('status').filter({ hasText: 'The shared backend changed versions' })
  await notice.waitFor()
  expect(await page.getByRole('dialog').count()).toBe(0)
  expect(await input.evaluate(element => document.activeElement === element)).toBe(true)
  expect(await input.innerText()).toBe(before)
  expect(await input.locator('[data-composer-command]').textContent()).toBe('/goal')
  expect(await root.locator('[data-user-message]').count()).toBe(0)
  expect(await notice.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
  await notice.getByRole('button', { name: 'Not now', exact: true }).click()
  await notice.waitFor({ state: 'hidden' })
  expect(await input.innerText()).toBe(before)
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage)
    .filter(key => key.startsWith('dsh.conversation.')).some((key) => {
      const value = localStorage.getItem(key)
      return value !== null && value.includes('unsent objective')
        && value.includes('UNSENT_EDITOR_CAPTURE') && value.includes('"command"')
    }))).toBe(true)
  await page.reload()
  await input.locator('[data-composer-command]').waitFor()
  expect(await input.locator('[data-composer-command]').textContent()).toBe('/goal')
  expect(await input.innerText()).toBe(before)
  expect(await input.locator('[data-composer-chip="editor-context"]').textContent()).toContain('context.ts · v7*')
  expect(await root.locator('[data-user-message]').count()).toBe(0)
  await compareOrRefreshGolden(fileURLToPath(new URL('./expected/vscode-context/release.expected.md', import.meta.url)),
    ['- Release notice: same version with a different build; editor plugins and focused draft remain mounted',
      '- Capture guard: inserting before the command is refused; moving after it retains the command and argument text',
      '- Not now: dismisses the notice without submitting or clearing the draft',
      '- Page reload: restores the atomic /goal command and immutable editor capture without sending a message',
      '- Layout: notice and actions remain contained at 390 px'].join('\n'), webSnapshotMode())
})

it('keeps shared credential masking and reveal controls in an editor conversation', async (context) => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('../../../packages/bundle/vscode-app/cordis.patch.yml', import.meta.url)),
  })
  context.onTestFinished(() => scaffold.close())
  const fixture = await readFile(new URL('../../../snapshots/web/seeded-history/session.v3.jsonl', import.meta.url), 'utf8')
  const original = 'Use the read tool twice in one assistant message: read a.txt and b.txt. Then reply with the single word DONE and stop.'
  const key = ['sk', '-', '0123456789abcdef0123456789abcdef'].join('')
  const prompt = `${key} is the key for this task.`
  const recording = fixture.replace(original, prompt)
  expect(fixtureUserPrompts(recording)).toContain(prompt)
  const sessionId = await seedSession(scaffold, recording, 'vscode-secret-mask')
  const browser = await chromium.launch(process.env.DSH_VSCODE_TEST_BROWSER === 'msedge' ? { channel: 'msedge' } : {})
  context.onTestFinished(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 420, height: 900 }, locale: 'en-US' })
  await page.addInitScript((workspace) => {
    Reflect.set(globalThis, '__DSH_VSCODE__', {
      workspace: () => workspace, capture: async () => null, preview: () => {}, configure: () => {},
      selected: () => {}, lastSession: () => undefined, ready: () => {}, openFile: () => {}, openChanges: () => {},
    })
  }, scaffold.workspaceCwd)
  await page.goto(scaffold.authenticatedUrl)
  const root = page.locator('[data-vscode-conversation]')
  const row = root.locator(`nav button[data-session-id="${sessionId}"]`)
  await row.click()
  const run = root.locator('[data-user-message] [data-secret]').first()
  const masked = key.slice(0, 8) + '*'.repeat(key.length - 8)
  await expect.poll(() => run.textContent()).toBe(masked)
  await run.getByRole('button', { name: 'Show secret', exact: true }).click()
  await expect.poll(() => run.textContent()).toBe(key)
  await root.getByRole('button', { name: 'Back to conversations', exact: true }).click()
  await row.click()
  await expect.poll(() => run.textContent()).toBe(masked)
})

it('renders explicit editor references and native previews in a narrow conversation', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('../../../packages/bundle/vscode-app/cordis.patch.yml', import.meta.url)),
  })
  try {
    const browser = await chromium.launch(process.env.DSH_VSCODE_TEST_BROWSER === 'msedge' ? { channel: 'msedge' } : {})
    try {
      const page = await browser.newPage({ viewport: { width: 420, height: 900 }, locale: 'en-US', timezoneId: 'Asia/Shanghai' })
      const snapshot = 'Editor context snapshot (explicitly attached by the user):\n{"version":7,"dirty":true,"text":"unsaved 你好"}\n'
      await page.addInitScript(({ workspace, snapshot }) => {
        const state = { preview: '', configured: false, selected: '' }
        Reflect.set(globalThis, '__DSH_EDITOR_OBSERVATIONS__', state)
        Reflect.set(globalThis, '__DSH_VSCODE__', {
          workspace: () => workspace, capture: async () => ({ label: 'context.ts · v7*', text: snapshot }),
          preview: (text: string) => { state.preview = text }, configure: () => { state.configured = true },
          selected: (id: string) => { state.selected = id }, lastSession: () => undefined, ready: () => {},
          openFile: () => {}, openChanges: () => {},
        })
      }, { workspace: scaffold.workspaceCwd, snapshot })
      await page.goto(scaffold.authenticatedUrl)
      const root = page.locator('[data-vscode-conversation]')
      const input = root.locator('[data-composer-input][contenteditable="true"]').first()
      await input.waitFor()
      await root.getByRole('navigation', { name: 'All conversations' }).waitFor()
      await root.getByRole('button', { name: 'Add files or run commands', exact: true }).click()
      const fileOption = page.getByRole('option', { name: 'File', exact: true })
      await fileOption.waitFor()
      const chooser = page.waitForEvent('filechooser')
      await fileOption.click({ timeout: 5_000 })
      await (await chooser).setFiles({ name: 'editor-upload.txt', mimeType: 'text/plain', buffer: Buffer.from('EDITOR_UPLOAD_BYTES') })
      await root.getByText('editor-upload.txt', { exact: true }).waitFor()
      await expect.poll(async () => root.getByRole('button', { name: 'Send message', exact: true }).isEnabled()).toBe(true)
      expect(await root.getByRole('button', { name: 'History', exact: true }).count()).toBe(0)
      expect(await root.getByRole('button', { name: 'New conversation', exact: true }).count()).toBe(0)
      expect(await root.getByRole('button', { name: 'Attach file', exact: true }).count()).toBe(0)
      await root.getByRole('button', { name: 'Attach selection', exact: true }).click()
      const chip = input.locator('[data-composer-chip="editor-context"]')
      await chip.waitFor()
      expect(await chip.textContent()).toContain('context.ts · v7*')
      await chip.click()
      await expect.poll(() => page.evaluate(() => (Reflect.get(globalThis, '__DSH_EDITOR_OBSERVATIONS__') as { preview: string }).preview))
        .toBe(snapshot)
      expect(await root.getByRole('button', { name: 'API settings', exact: true }).count()).toBe(0)
      expect(await root.locator('footer').getByRole('button').allTextContents()).toEqual(['Attach selection', 'Attach Problems'])
      expect(await page.evaluate(() => (Reflect.get(globalThis, '__DSH_EDITOR_OBSERVATIONS__') as { configured: boolean }).configured)).toBe(false)
      for (const width of [320, 420]) {
        await page.setViewportSize({ width, height: 900 })
        const geometry = await root.evaluate(element => ({ width: element.clientWidth, scroll: element.scrollWidth }))
        expect(geometry.scroll).toBeLessThanOrEqual(geometry.width)
        const listBox = await root.getByRole('navigation').boundingBox()
        const composerBox = await root.locator('[data-composer-seat]').boundingBox()
        const footerBox = await root.locator('footer').boundingBox()
        expect(listBox!.y + listBox!.height).toBeLessThanOrEqual(composerBox!.y + 1)
        expect(composerBox!.y + composerBox!.height).toBeLessThanOrEqual(footerBox!.y + 1)
        expect(footerBox!.y + footerBox!.height).toBeCloseTo(900, 0)
        const access = root.getByRole('button', { name: /^Access mode/ })
        await access.focus()
        await page.keyboard.press('Enter')
        const menu = page.getByRole('menu').last()
        await menu.waitFor()
        const bounds = await menu.boundingBox()
        expect(bounds!.x).toBeGreaterThanOrEqual(0)
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width)
        await page.keyboard.press('Escape')
        await menu.waitFor({ state: 'hidden' })
        await access.click()
        await menu.waitFor()
        await root.locator('header strong').click()
        await menu.waitFor({ state: 'hidden' })
        const add = root.getByRole('button', { name: 'Add files or run commands', exact: true })
        await add.click()
        const files = page.getByRole('option', { name: 'File', exact: true })
        await files.click({ trial: true })
        const fileMenu = page.locator('[data-trigger-menu]')
        const fileBounds = await fileMenu.boundingBox()
        expect(fileBounds!.x).toBeGreaterThanOrEqual(0)
        expect(fileBounds!.y).toBeGreaterThanOrEqual(0)
        expect(fileBounds!.x + fileBounds!.width).toBeLessThanOrEqual(width)
        await input.press('Escape')
        await fileMenu.waitFor({ state: 'hidden' })
        await add.click()
        await files.waitFor()
        await root.locator('header strong').click()
        await fileMenu.waitFor({ state: 'hidden' })
      }
      for (const draft of ['unsent draft', '/']) {
        await writeComposerDraft(page, input, draft)
        const markup = await input.innerHTML()
        for (const chord of ['Alt+Enter', 'Meta+Alt+Enter', 'Control+Alt+Enter', 'Control+Meta+Enter', 'Meta+Shift+Enter', 'Control+Shift+Enter']) {
          await input.press(chord)
          expect(await input.innerHTML(), `${draft}: ${chord}`).toBe(markup)
        }
        await input.press('Escape')
      }
      await writeComposerDraft(page, input, 'first line')
      await input.press('Shift+Enter')
      await page.keyboard.insertText('second line')
      expect(await input.innerText()).toBe('first line\nsecond line')
      await input.dispatchEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: true })
      expect(await input.innerText()).toBe('first line\nsecond line')
      expect(await root.locator('[data-user-message]').count()).toBe(0)
      await page.addStyleTag({ content: await readFile(new URL('../../vscode/resources/editor.css', import.meta.url), 'utf8') })
      for (const [theme, background, foreground] of [
        ['vscode-light', 'rgb(255, 255, 255)', 'rgb(0, 0, 0)'],
        ['vscode-dark', 'rgb(30, 30, 30)', 'rgb(240, 240, 240)'],
        ['vscode-high-contrast', 'rgb(0, 0, 0)', 'rgb(255, 255, 0)'],
        ['vscode-high-contrast-light', 'rgb(255, 255, 255)', 'rgb(0, 0, 128)'],
      ]) {
        await page.evaluate(({ theme, background, foreground }) => {
          document.body.className = theme!
          document.body.style.setProperty('--vscode-sideBar-background', background!)
          document.body.style.setProperty('--vscode-foreground', foreground!)
          document.body.style.setProperty('--vscode-input-background', background!)
        }, { theme, background, foreground })
        await expect.poll(() => page.evaluate(() => document.body.hasAttribute('data-ds-dark-theme')))
          .toBe(theme === 'vscode-dark' || theme === 'vscode-high-contrast')
        expect(await root.evaluate(element => getComputedStyle(element).backgroundColor)).toBe(background)
        expect(await root.evaluate(element => getComputedStyle(element).color)).toBe(foreground)
        expect(await root.locator('[data-composer-card]').evaluate(element => getComputedStyle(element).backgroundColor)).toBe(background)
      }
      await compareOrRefreshGolden(fileURLToPath(new URL('./expected/vscode-context/interaction.expected.md', import.meta.url)),
        ['- Editor layout: single column at 320/420 px', '- Initial layout: all conversations when this workspace is empty, above a bottom-docked new-message composer', '- Selection reference: context.ts · v7*',
          '- Preview: exact immutable snapshot', '- Footer: selection and Problems only; no API settings, History, new-conversation or file button',
          '- Plus menu: file chooser uploads editor-upload.txt; menu stays clickable and viewport-contained; Escape and outside click dismiss',
          '- Keyboard: modified Enter and IME retain drafts; Shift+Enter inserts a line',
          '- Permission menu: viewport-contained; Escape and outside click dismiss',
          '- Theme: light, dark, high contrast dark/light carrier colors'].join('\n'),
        webSnapshotMode())
    } finally { await browser.close() }
  } finally { await scaffold.close() }
})
