/** Exercise a development extension or an installed VSIX in an isolated VS Code window. */
import { typeText } from './keyboard-input.mjs'
import { spawn } from 'node:child_process'
import { cp, glob, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import * as yaml from 'js-yaml'
import { EXTENSION_ID } from './extension-identity.mjs'
import { selectRecoveredSession } from './session-restoration.mjs'

const { positionals: [executable, ...extraPositionals], values } = parseArgs({ allowPositionals: true,
  options: { vsix: { type: 'string' }, 'fresh-shared': { type: 'boolean' }, 'shared-home': { type: 'string' }, 'live-home': { type: 'string' }, onboarding: { type: 'boolean' }, interactions: { type: 'boolean' }, faults: { type: 'boolean' }, 'fault-case': { type: 'string' }, 'compat-case': { type: 'string' }, ux: { type: 'boolean' }, security: { type: 'boolean' }, trust: { type: 'boolean' } } })
if (!executable) throw new Error('Pass the absolute VS Code executable path, not its shell wrapper')
if (extraPositionals.length) throw new Error('Pass only one VS Code executable; select scenarios with named options')
if (values['fresh-shared'] && values['shared-home']) {
  throw new Error('--fresh-shared cannot select an existing shared home')
}
if (values.onboarding && (!values['fresh-shared'] || values['live-home'] || values.faults || values.interactions || values.security || values.trust || values.ux || values['compat-case'])) throw new Error('--onboarding requires a separate --fresh-shared check without live credentials')
if (values['shared-home'] && (values['live-home'] || values.faults || values.interactions || values.security || values.trust || values['compat-case'])) {
  throw new Error('--shared-home supports only keyless smoke and --ux against a test-owned Desktop home')
}
if ((values.ux || values.security || values.trust) && (values['live-home'] || values.faults || values.interactions || values['compat-case']
  || [values.ux, values.security, values.trust].filter(Boolean).length > 1)) {
  throw new Error('--ux, --security and --trust are separate keyless checks; select without model, fault, or compatibility options')
}
if (values.trust && !values.vsix) throw new Error('--trust requires an installed --vsix, not a development extension')
if (values.interactions && !values['live-home']) throw new Error('--interactions requires --live-home')
if (values['compat-case'] && (!values['live-home'] || values.faults || values.interactions
  || !['migration', 'auto-review', 'compaction', 'timed-question', 'reminder'].includes(values['compat-case']))) {
  throw new Error('--compat-case requires --live-home and one of migration, auto-review, compaction, timed-question, reminder; it cannot combine with --faults or --interactions')
}
if (values.faults && values['fault-case'] !== 'plugins' && !values['live-home']) throw new Error('Model fault probes require --live-home')
if (values['fault-case'] && (!values.faults || !['plugins', 'reconnect', 'crash', 'streaming', 'rebuild'].includes(values['fault-case']))) {
  throw new Error('--fault-case requires --faults and one of plugins, reconnect, crash, streaming, rebuild')
}
const app = fileURLToPath(new URL('..', import.meta.url))
const ui = values.onboarding || values.ux || values.security || values.trust || !!values['live-home'] || values['fault-case'] === 'plugins'
const root = await mkdtemp(join(tmpdir(), 'dsh-vscode-editor-test-'))
const userData = join(root, 'user-data')
const extensions = join(root, 'extensions')
const environment = { ...process.env, VSCODE_PORTABLE: root }
if (values['fresh-shared']) environment.DSH_HOME = join(root, 'fresh-shared-home')
delete environment.ELECTRON_RUN_AS_NODE
let child
let browser
let completion
let heldDesktop
let mockProvider
let faultFailures = false
const stop = async () => {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  if (process.platform === 'win32' && child.pid) {
    await new Promise((resolve, reject) => {
      const kill = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      kill.once('error', reject)
      kill.once('close', resolve)
    })
  } else child.kill('SIGKILL')
  await completion
}
async function waitFor(operation, timeout = 60_000, requireEditor = true) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const result = await operation()
    if (result) return result
    if (requireEditor && child?.exitCode !== null && child?.exitCode !== undefined) throw new Error('VS Code exited during UI qualification')
    await delay(100)
  }
  throw new Error('VS Code UI qualification timed out')
}
async function readIfPresent(path) {
  try { return await readFile(path, 'utf8') }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}
try {
  const workspace = join(root, 'workspace')
  await mkdir(workspace)
  await mkdir(join(userData, 'User'), { recursive: true })
  await writeFile(join(userData, 'User/settings.json'), JSON.stringify({
    ...values['fresh-shared'] ? {} : { 'dsh.backend': values['shared-home'] ? 'shared' : 'isolated' },
    ...(values['shared-home'] ? { 'dsh.desktopHome': resolve(values['shared-home']) } : {}),
    'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'workbench.startupEditor': 'none' }))
  let extensionPath = resolve(app, 'lib/extension')
  if (values.vsix) {
    const cliCandidates = [join(dirname(executable), 'resources/app/out/cli.js'),
      ...(await readdir(dirname(executable), { withFileTypes: true })).filter(entry => entry.isDirectory() && /^[a-f0-9]+$/i.test(entry.name))
        .map(entry => join(dirname(executable), entry.name, 'resources/app/out/cli.js'))]
    const cli = await waitFor(async () => {
      for (const candidate of cliCandidates) if (await readIfPresent(candidate)) return candidate
      throw new Error('VS Code CLI entry was not found beside the executable')
    })
    const install = spawn(executable, [cli,
      '--user-data-dir', userData, '--shared-data-dir', join(root, 'shared'), '--extensions-dir', extensions, '--install-extension', resolve(values.vsix)],
    { cwd: root, env: { ...environment, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true, stdio: 'inherit' })
    const code = await new Promise((resolve, reject) => { install.once('error', reject); install.once('close', resolve) })
    if (code !== 0) throw new Error('Isolated VSIX installation failed')
    const entry = (await readdir(extensions)).find(name => name.startsWith(`${EXTENSION_ID}-`))
    if (!entry) throw new Error('Installed extension was not found')
    extensionPath = join(extensions, entry)
  }
  if (values['live-home']) {
    // No credentials or Desktop state are copied into the test workspace, artifact, or results.
    let credential
    try { credential = yaml.load(await readFile(join(resolve(values['live-home']), '.credentials.yaml'), 'utf8'))?.refs?.DEEPSEEK_API_KEY }
    catch { throw new Error('Cannot read the selected Desktop DeepSeek credential') }
    if (typeof credential !== 'string' || !credential) throw new Error('Selected Desktop home has no DeepSeek API key reference')
    environment.DEEPSEEK_API_KEY = credential
  }
  if (ui) environment.DSH_VSCODE_TEST_UI = root
  if (values.onboarding) {
    const { startMockLlmServer } = await import('../../../packages/test-support/llm-mock-server/lib/index.js')
    mockProvider = await startMockLlmServer({ sequence: ['success'], repeatLast: true,
      successText: 'NATIVE_ONBOARDING_DONE\n\n[Download fixture](./menu-download.txt)' })
    environment.DSH_VSCODE_TEST_ONBOARDING = '1'
  }
  if (values['shared-home']) environment.DSH_VSCODE_TEST_SHARED = '1'
  if (values['fresh-shared']) environment.DSH_VSCODE_TEST_FRESH_SHARED = '1'
  if (values.security) environment.DSH_VSCODE_TEST_SECURITY = '1'
  if (values.faults || values['compat-case']) environment.DSH_VSCODE_TEST_FAULTS = '1'
  if (values.trust) {
    extensionPath = join(root, 'trust-driver')
    await mkdir(extensionPath)
    await writeFile(join(extensionPath, 'package.json'), JSON.stringify({ name: 'trust-driver', publisher: 'dsh-test', version: '0.0.1',
      engines: { vscode: '^1.100.0' }, main: './probe.cjs', activationEvents: ['onStartupFinished'],
      capabilities: { untrustedWorkspaces: { supported: true } } }))
    await cp(join(app, 'lib/trust-host.cjs'), join(extensionPath, 'probe.cjs'))
    await mkdir(join(userData, 'User'), { recursive: true })
    await writeFile(join(userData, 'User/settings.json'), JSON.stringify({ 'security.workspace.trust.startupPrompt': 'never',
      'security.workspace.trust.enabled': true, 'telemetry.telemetryLevel': 'off', 'update.mode': 'none', 'workbench.startupEditor': 'none',
      'dsh.backend': values['fresh-shared'] ? 'shared' : 'isolated' }))
    if (values['fresh-shared']) {
      const installed = (await readdir(extensions)).find(name => name.startsWith(`${EXTENSION_ID}-`))
      const runtime = join(extensions, installed, 'runtime')
      const metadata = JSON.parse(await readFile(join(extensions, installed, 'runtime.json'), 'utf8'))
      const { acquireSharedHost } = await import('../../shared-host/lib/client.js')
      heldDesktop = await acquireSharedHost({ home: environment.DSH_HOME, version: metadata.dshVersion, role: 'desktop',
        launch: { protocol: 1, version: metadata.dshVersion, node: process.execPath, runtime },
        environment: { ...process.env, DSH_TELEMETRY_DISABLED: '1' } })
      environment.DSH_VSCODE_TRUST_KEEP_PID = String(heldDesktop.ready.pid)
    }
  }
  child = spawn(executable, [workspace, '--new-window', ...values.trust ? [] : ['--disable-extensions', '--disable-workspace-trust'],
    '--skip-welcome', '--skip-release-notes', '--locale=en', '--user-data-dir', userData, '--shared-data-dir', join(root, 'shared'), '--extensions-dir', extensions,
    ...ui ? ['--remote-debugging-port=0', '--remote-debugging-address=127.0.0.1'] : [],
    '--extensionDevelopmentPath=' + extensionPath, ...values.trust ? [] : ['--extensionTestsPath=' + resolve(app, 'lib/extension-host.cjs')]],
  { cwd: workspace, stdio: 'inherit', windowsHide: true, env: environment })
  completion = new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve) })
  let timedOut = false
  const timer = setTimeout(() => { timedOut = true; void stop() }, 300_000)
  try {
    if (ui) {
      await waitFor(async () => {
        if (values.trust) {
          const failure = await readIfPresent(join(root, 'failed'))
          if (failure) throw new Error(failure)
        }
        return readIfPresent(join(root, 'ready'))
      }, 120_000)
      const devtools = await waitFor(() => readIfPresent(join(userData, 'DevToolsActivePort')))
      const [port, socketPath] = devtools.trim().split('\n')
      browser = await chromium.connectOverCDP(`ws://127.0.0.1:${Number(port)}${socketPath}`)
      if (values.trust) {
        const { runWorkspaceTrustCheck } = await import('./test-trust.mjs')
        await runWorkspaceTrustCheck({ browser, root, waitFor, readIfPresent, heldDesktop })
      } else {
      const cdp = await browser.newBrowserCDPSession()
      const target = await waitFor(async () => (await cdp.send('Target.getTargets')).targetInfos
        .find(target => target.type === 'iframe' && target.url.startsWith('vscode-webview://')))
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: false })
      let sequence = 0
      const request = (method, params) => new Promise((resolve, reject) => {
        const id = ++sequence
        const done = (event) => {
          if (event.sessionId !== sessionId) return
          const message = JSON.parse(event.message)
          if (message.id !== id) return
          clearTimeout(timer)
          cdp.off('Target.receivedMessageFromTarget', done)
          if (message.error) reject(new Error(`VS Code test target refused ${method} (${message.error.code}): ${message.error.message}`))
          else resolve(message.result)
        }
        const timer = setTimeout(() => { cdp.off('Target.receivedMessageFromTarget', done); reject(new Error('Webview test command timed out')) }, 15_000)
        cdp.on('Target.receivedMessageFromTarget', done)
        void cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) }).catch(reject)
      })
      const evaluate = async (body) => {
        const result = await request('Runtime.evaluate', { expression: `(() => {
          const doc = document.querySelector('[data-vscode-conversation]') ? document : document.querySelector('iframe')?.contentDocument ?? document;
          const root = doc.querySelector('[data-vscode-conversation]');
          ${body}
        })()`, returnByValue: true, awaitPromise: true, allowUnsafeEvalBlockedByCSP: false })
        if (result.exceptionDetails) {
          await writeFile(join(app, 'lib/editor-dom-exception.json'), JSON.stringify(result.exceptionDetails, null, 2))
          throw new Error('Webview test DOM action failed; see lib/editor-dom-exception.json')
        }
        return result.result.value
      }
      await waitFor(() => evaluate('return !!root'))
      if (values.onboarding) {
        const { runOnboardingCheck } = await import('./test-onboarding.mjs')
        await runOnboardingCheck({ browser, root, evaluate, request, waitFor, readIfPresent, endpoint: mockProvider.baseURL,
          provider: mockProvider, home: environment.DSH_HOME })
        const { runDraftReturnCheck } = await import('./test-draft-return.mjs')
        await runDraftReturnCheck({ evaluate, request, waitFor })
          if (values.vsix) {
            const { runPackageTransportCheck } = await import('./test-package-transport.mjs')
            await runPackageTransportCheck({ evaluate, extensionPath })
          }
      } else if (values.security) {
        const { runSecurityCheck } = await import('./test-security.mjs')
        await runSecurityCheck({ evaluate, waitFor })
        const { runWindowIsolation } = await import('./test-windows.mjs')
        const primaryPid = JSON.parse(await readFile(join(root, 'runtime-ready'), 'utf8')).pid
        await runWindowIsolation({ executable, extensionPath, root, workspace, app, environment, waitFor, readIfPresent, primaryPid })
      } else if (values.ux) {
        const { runEditorUxCheck } = await import('./test-editor-ux.mjs')
        await runEditorUxCheck({ evaluate, request, waitFor })
      } else if (values['compat-case']) {
        const { runCompatibilityCheck } = await import('./test-compatibility.mjs')
        const presetFile = values.vsix ? join(extensionPath, 'runtime/node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml')
          : resolve(app, '../../packages/bundle/web-app/presets/standard.patch.yml')
        await runCompatibilityCheck({ root, workspace, evaluate, request, waitFor, readIfPresent, presetFile,
          sharedHome: values['fresh-shared'] ? environment.DSH_HOME : undefined, selected: values['compat-case'] })
      } else if (values.faults) {
        const contexts = []
        const observeContext = event => {
          if (event.sessionId !== sessionId) return
          const message = JSON.parse(event.message)
          if (message.method === 'Runtime.executionContextCreated') contexts.push(message.params.context)
        }
        cdp.on('Target.receivedMessageFromTarget', observeContext)
        await request('Runtime.enable')
        let contextId
        for (const context of contexts) {
          const result = await request('Runtime.evaluate', { contextId: context.id,
            expression: 'typeof __DSH_VSCODE__ !== "undefined"', returnByValue: true })
          if (result.result.value) contextId = context.id
        }
        cdp.off('Target.receivedMessageFromTarget', observeContext)
        if (contextId === undefined) throw new Error('DSH Webview execution context was not found')
        const { runFaultChecks } = await import(['streaming', 'rebuild'].includes(values['fault-case'])
          ? './test-active-faults.mjs' : './test-faults.mjs')
        const results = await runFaultChecks({ root, workspace, evaluate, request, contextId, waitFor, readIfPresent,
          sharedHome: values['fresh-shared'] ? environment.DSH_HOME : undefined, selected: values['fault-case'] })
        await writeFile(join(app, `lib/fault-results${values['fault-case'] ? '-' + values['fault-case'] : ''}.json`), JSON.stringify(results, null, 2) + '\n')
        faultFailures = results.some(result => !result.passed)
      } else {
      await waitFor(() => evaluate("const button = [...root.querySelectorAll('button')].find(button => /Attach selection|附加选区/.test(button.textContent)); return button && !button.disabled && !!root.querySelector('[data-composer-input]')"))
      await evaluate("[...root.querySelectorAll('button')].find(button => /Attach selection|附加选区/.test(button.textContent)).click()")
      await waitFor(() => evaluate("return !!root.querySelector('[data-composer-chip=\"editor-context\"]')"))
      await evaluate("root.querySelector('[data-composer-input]').focus()")
      const key = async (key, code, windowsVirtualKeyCode) => {
        await request('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode })
        await request('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode })
      }
      await key('End', 'End', 35)
      await typeText({ request, evaluate }, ' Read the attached editor snapshot. Reply with the value of editorOnly, replacing its VSCODE_ prefix with VERIFIED_. Do not call tools.')
      await key('Enter', 'Enter', 13)
      await waitFor(() => evaluate(`return root.innerText.includes('VERIFIED_UNSAVED_42')
        && ![...root.querySelectorAll('button')].some(button => /Stop generat|停止生成/.test(button.getAttribute('aria-label') ?? ''))`), 120_000)
      let logged = false
      let logsRead = 0
      const { readSessionLog } = await import('../lib/session-log.mjs')
      for await (const path of glob(['**/homes/*/sessions/**/*.jsonl', '**/homes/*/sessions/**/*.jsonl.zstd',
        ...values['fresh-shared'] ? ['fresh-shared-home/sessions/**/*.jsonl', 'fresh-shared-home/sessions/**/*.jsonl.zstd'] : []], { cwd: root })) {
        logsRead++
        const events = await readSessionLog(join(root, path))
        logged ||= events.some(event => event.type === 'user/message' && event.data.content.some(block =>
          block.type === 'text' && block.text.includes('VSCODE_UNSAVED_42') && /"dirty"\s*:\s*true/.test(block.text)))
      }
      if (!logged) throw new Error(`Submitted editor snapshot was not found in the durable Session log (${logsRead} logs read)`)
      console.log('VSCODE_LIVE_CONTEXT_OK: model completed through the real Webview bridge')
      if (values.interactions) {
        const uploaded = await evaluate(`return (async () => {
          const win = doc.defaultView;
          const sessionId = win.__DSH_VSCODE__.lastSession();
          const response = await win.fetch('/api/session/uploadFileBinary?' + new URLSearchParams({ sessionId, name: 'bridge-bytes.bin' }),
            { method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: new Uint8Array([0, 1, 127, 128, 255]) });
          const receipt = await response.json();
          return response.status === 200 && receipt.ok && receipt.value.file.bytes === 5;
        })()`)
        if (!uploaded) throw new Error('Webview binary upload did not return the expected receipt')
        console.log('VSCODE_BINARY_UPLOAD_OK')
      }
      await evaluate("root.querySelector('[data-composer-input]').focus()")
      await typeText({ request, evaluate }, 'Write a very long, detailed explanation of TypeScript generics. Do not call tools.')
      await key('Enter', 'Enter', 13)
      await waitFor(() => evaluate("return [...root.querySelectorAll('button')].some(button => /Stop generat|停止生成/.test(button.getAttribute('aria-label') ?? ''))"))
      if (values.interactions) {
        await evaluate("root.querySelector('[data-composer-input]').focus()")
        await typeText({ request, evaluate }, 'Instead, finish with QUEUE_STEER_ACCEPTED.')
        await key('Enter', 'Enter', 13)
        await waitFor(() => evaluate("return !!root.querySelector('[data-queue-dock] [aria-label=\"Steer queued message\"]:not(:disabled)')"))
        await evaluate("root.querySelector('[data-queue-dock] [aria-label=\"Steer queued message\"]').click()")
        await waitFor(() => evaluate("return !root.querySelector('[data-queue-dock] [aria-label=\"Steer queued message\"]') && root.innerText.includes('QUEUE_STEER_ACCEPTED')"))
        console.log('VSCODE_LIVE_QUEUE_STEER_OK')
      }
      await evaluate("[...root.querySelectorAll('button')].find(button => /Stop generat|停止生成/.test(button.getAttribute('aria-label') ?? '')).click()")
      await waitFor(() => evaluate("return ![...root.querySelectorAll('button')].some(button => /Stop generat|停止生成/.test(button.getAttribute('aria-label') ?? ''))"))
      console.log('VSCODE_LIVE_CANCEL_OK')
      if (values.interactions) {
        await evaluate("root.querySelector('[aria-label^=\"Access mode\"]').click()")
        await waitFor(() => evaluate("return [...doc.querySelectorAll('[role=menuitem]')].some(item => item.textContent.includes('Read Only'))"))
        await evaluate("[...doc.querySelectorAll('[role=menuitem]')].find(item => item.textContent.includes('Read Only')).click()")
        await evaluate("root.querySelector('[data-composer-input]').focus()")
        await typeText({ request, evaluate }, 'Use a file-writing tool to create reviewed.txt with exactly REVIEWED_FROM_VSCODE and a final newline. Request the necessary approval. Do not run shell commands. After writing, reply EDIT_DONE.')
        await key('Enter', 'Enter', 13)
        await waitFor(() => evaluate("return !!root.querySelector('[data-approval-key]')"), 90_000)
        await evaluate("[...root.querySelector('[data-approval-key]').querySelectorAll('button')].find(button => /Allow once|允许一次/.test(button.textContent)).click()")
        await waitFor(async () => (await readIfPresent(join(workspace, 'reviewed.txt'))) === 'REVIEWED_FROM_VSCODE\n', 90_000)
        await waitFor(() => evaluate("return !!root.querySelector('[data-changed-files]') && ![...root.querySelectorAll('button')].some(button => /Stop generat|停止生成/.test(button.getAttribute('aria-label') ?? ''))"))
        await evaluate("[...root.querySelector('[data-changed-files]').querySelectorAll('button')].find(button => (button.getAttribute('aria-label') ?? '').includes('reviewed.txt')).click()")
        await waitFor(() => readIfPresent(join(root, 'review-ok')))
        console.log('VSCODE_LIVE_APPROVAL_DIFF_OK')
        const downloaded = await evaluate(`return (async () => {
          const response = await doc.defaultView.fetch('/api/file?' + new URLSearchParams({ path: ${JSON.stringify(join(workspace, 'reviewed.txt'))} }));
          return response.ok && await response.text() === 'REVIEWED_FROM_VSCODE\\n';
        })()`)
        if (!downloaded) throw new Error('Webview file download changed the captured test bytes')
        console.log('VSCODE_FILE_DOWNLOAD_OK')
        await evaluate("root.querySelector('[data-composer-input]').focus()")
        await typeText({ request, evaluate }, 'Use ask_user_question to ask which label to use, with exactly two options: Alpha and Beta. Wait for my answer, then reply exactly QUESTION_DONE. Do not call other tools.')
        await key('Enter', 'Enter', 13)
        await waitFor(() => evaluate("return !!root.querySelector('[data-question-key] [role=radio][aria-label=Alpha]')"), 90_000)
        await evaluate("const option = root.querySelector('[data-question-key] [role=radio][aria-label=Alpha]'); option.focus(); option.click()")
        await key('Enter', 'Enter', 13)
        await waitFor(() => evaluate("return !root.querySelector('[data-question-key]') && root.innerText.split('QUESTION_DONE').length >= 3 && ![...root.querySelectorAll('button')].some(button => /Stop generat|停止生成/.test(button.getAttribute('aria-label') ?? ''))"), 90_000)
        console.log('VSCODE_LIVE_QUESTION_OK')
        await browser.contexts()[0].pages()[0].screenshot({ path: join(app, 'lib/live-interactions.png') })
        const previousMessages = await evaluate("return [...root.querySelectorAll('[data-user-message]')].map(element => element.textContent)")
        const previousSession = await evaluate("return doc.defaultView.__DSH_VSCODE__.lastSession()")
        await writeFile(join(root, 'reload'), 'requested')
        await waitFor(() => readIfPresent(join(root, 'reloaded')))
        await waitFor(() => evaluate(`return (${selectRecoveredSession.toString()})(root, ${JSON.stringify(previousSession)})`))
        await waitFor(() => evaluate(`return root?.innerText.includes('QUESTION_DONE') && JSON.stringify([...root.querySelectorAll('[data-user-message]')].map(element => element.textContent)) === ${JSON.stringify(JSON.stringify(previousMessages))}`))
        if (await evaluate('return doc.defaultView.__DSH_VSCODE__?.lastSession()') !== previousSession) throw new Error('Runtime restart selected a different Session')
        console.log('VSCODE_LIVE_RESUME_OK: prior messages restored once after runtime restart')
      }
      }
      }
      await writeFile(join(root, 'done'), 'passed')
      await browser.close()
      browser = undefined
    }
    const code = await completion
    if (timedOut || code !== 0) throw new Error(`VS Code smoke failed: timeout=${timedOut}, exit=${code}`)
    if (faultFailures) throw new Error('VS Code fault qualification failed; see lib/fault-results*.json')
  } finally { clearTimeout(timer) }
} finally {
  await browser?.close()
  await stop()
  await mockProvider?.close()
  if (heldDesktop) {
    await heldDesktop.close()
    await waitFor(() => { try { process.kill(heldDesktop.ready.pid, 0); return false } catch (error) {
      if (error.code !== 'ESRCH') throw error; return true
    } }, 30_000, false)
  }
  await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
