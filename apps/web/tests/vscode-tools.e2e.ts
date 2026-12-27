/** Recorded tool groups remain navigable inside the editor's narrow conversation. */
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { expect, it } from 'vitest'
import type {} from '@deepseek-ai/dsh-workspace'
import { launchWebScaffold, seedSession, watchConsole } from './scaffold.ts'
import { expandOwningTurnProcess } from './support.ts'

it('keeps grouped tool results accessible at editor sidebar widths', async () => {
  const scaffold = await launchWebScaffold({
    extraOverlayPath: fileURLToPath(new URL('../../../packages/bundle/vscode-app/cordis.patch.yml', import.meta.url)),
  })
  try {
    const id = await seedSession(scaffold,
      await readFile(new URL('../../../snapshots/web/tool-details/session.v3.jsonl', import.meta.url), 'utf8'),
      'vscode-tool-groups', 'standard')
    const workspace = await scaffold.ctx.workspaceRegistry.create(scaffold.workspaceCwd)
    await workspace.attachSession(id)
    const shells = [
      { fixture: 'bash-tool-turn', command: 'echo TERMINAL_OK', output: 'TERMINAL_OK' },
      { fixture: 'pwsh-omitted-description', command: "[Console]::Out.Write('PWSH_OK')", output: 'PWSH_OK' },
    ]
    for (const { fixture } of shells) {
      const recording = new URL(`../../../snapshots/session/${fixture}/session.v4.jsonl`, import.meta.url)
      await workspace.attachSession(await seedSession(scaffold, await readFile(recording, 'utf8'), fixture, 'standard'))
    }
    const browser = await chromium.launch(process.env.DSH_VSCODE_TEST_BROWSER === 'msedge' ? { channel: 'msedge' } : {})
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 900 }, locale: 'en-US', timezoneId: 'Asia/Shanghai' })
      const tripwire = watchConsole(page)
      await page.addInitScript(({ workspace, id }) => {
        Reflect.set(globalThis, '__DSH_VSCODE__', { workspace: () => workspace,
          capture: () => Promise.reject(new Error('No capture in recorded tool qualification')),
          preview: () => {}, configure: () => {}, selected: () => {}, lastSession: () => id,
          ready: () => {}, openFile: () => {}, openChanges: () => {},
        })
      }, { workspace: scaffold.workspaceCwd, id })
      await page.goto(scaffold.authenticatedUrl)
      const root = page.locator('[data-vscode-conversation]')
      await root.locator(`nav button[data-session-id="${id}"]`).click()
      const tool = root.locator('[data-tool="create_goal"]')
      await tool.waitFor({ state: 'attached' })
      const process = root.locator('[data-turn-process]').first()
      expect(await process.getAttribute('aria-expanded')).toBe('false')
      for (const width of [320, 420]) {
        await page.setViewportSize({ width, height: 900 })
        await expandOwningTurnProcess(page, tool)
        expect(await tool.isVisible()).toBe(true)
        expect(await root.locator('[data-chat-call-id] [data-tool]').count()).toBe(50)
        // The editor's narrow column uses the full available width at either size.
        const bubble = root.locator('[data-user-message]').first()
        expect(await bubble.evaluate(element => getComputedStyle(element.parentElement!).maxWidth)).toBe('100%')
        await tool.getByRole('button', { expanded: false }).first().click()
        expect(await tool.getByRole('button', { name: 'Inspect', exact: true }).isVisible()).toBe(true)
        expect(await tool.getByRole('listitem').count()).toBeGreaterThan(0)
        expect(await root.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
        await tool.getByRole('button', { expanded: true }).first().click()
        await process.focus()
        await page.keyboard.press('Enter')
        expect(await process.getAttribute('aria-expanded')).toBe('false')
        expect(await tool.isVisible()).toBe(false)
        expect(await process.evaluate(element => document.activeElement === element)).toBe(true)
      }
      // One-shot calls without a description must still expand as terminal cards.
      for (const { fixture, command, output } of shells) {
        await root.getByRole('button', { name: 'Back to conversations', exact: true }).click()
        await root.locator(`nav button[data-session-id="${fixture}"]`).click()
        const shell = root.locator('[data-variant="bash"]')
        await shell.waitFor({ state: 'attached', timeout: 15_000 })
        await expandOwningTurnProcess(page, shell)
        expect(await shell.innerText()).toContain(command)
        await shell.getByRole('button', { expanded: false }).first().click({ timeout: 10_000 })
        const terminal = shell.locator('[data-terminal]')
        await terminal.waitFor({ timeout: 10_000 })
        for (const width of [320, 420]) {
          await page.setViewportSize({ width, height: 900 })
          expect(await terminal.innerText()).toContain(output)
          expect(await root.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
        }
      }
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } finally { await browser.close() }
  } finally { await scaffold.close() }
})
