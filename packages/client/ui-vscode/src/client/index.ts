/** VS Code-only shell content; upstream plugins retain all Session and Conversation behavior. */
import type { Context } from '@deepseek-ai/cordis'
import { createElement } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-modules/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-api-workspace-controller/client'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { EditorInjected, WorkspaceBoot } from './contract.ts'
import { Conversation } from './Conversation.tsx'
import { Root, type RootInjected } from './Root.tsx'
import { en, zh } from './locales.ts'
import { captureSource, insertCapture } from './capture.ts'
import { installEditorTheme } from './theme.ts'

/** Shared Client services required by this presentation. */
export const inject = ['slots', 'locale', 'modules', 'sessions', 'workspaces', 'uiWorkspace', 'uiConversation', 'conversation', 'inputTriggers', 'theme']

/**
 * Register editor presentation over the shared Web graph.
 * @param ctx Client services.
 */
export function apply(ctx: Context): void {
  const editor = globalThis.__DSH_VSCODE__
  if (editor === undefined) return
  installEditorTheme(ctx)
  const boot = createSnapshotStore<WorkspaceBoot>({ state: 'loading' })
  const lifetime = { closed: false }
  const closed = (): boolean => lifetime.closed
  ctx.provide('conversationEditor', {
    openFile: (sessionId, path, line) => {
      const cwd = ctx.sessions.list.getSnapshot().byId[sessionId]?.cwd
      if (cwd === undefined) return Promise.reject(new Error('Viewed Session has no original project directory'))
      editor.openFile(cwd, path, line)
      return Promise.resolve()
    },
    openChanges: (sessionId, seq, index) => { editor.openChanges(sessionId, seq, index) },
  })
  let started = false
  const initialize = (): void => {
    if (lifetime.closed || started || ctx.workspaces.list.getSnapshot().phase !== 'ready' || ctx.sessions.list.getSnapshot().phase !== 'ready') return
    started = true
    boot.set({ state: 'loading' })
    void ctx.workspaces.create({ path: editor.workspace() }).then(async (workspace) => {
      if (closed()) return
      await ctx.uiWorkspace.openWorkspace(workspace.workspaceId)
      if (!closed()) boot.set({ state: 'ready', workspaceId: workspace.workspaceId })
    }).catch(() => { if (!lifetime.closed) boot.set({ state: 'error' }) })
  }
  ctx.effect(() => ctx.locale.register('vscode', { en, zh }))
  ctx.effect(() => ctx.inputTriggers.registerSource(captureSource(editor)))
  const t = ctx.locale.bind('vscode')
  ctx.effect(() => {
    const offWorkspaces = ctx.workspaces.list.subscribe(initialize)
    const offSessions = ctx.sessions.list.subscribe(initialize)
    initialize()
    return () => { lifetime.closed = true; offSessions(); offWorkspaces() }
  })
  const injected = (sessionId: SessionId | undefined): EditorInjected => ({
    capture: (kind, signal, span) => {
      if (sessionId === undefined) return
      const scope = ctx.sessions.scope(sessionId)
      if (scope === undefined) return
      const input = ctx.conversation.input.for(scope)
      if (input.state.getSnapshot().claim !== undefined && span.end === 0) {
        input.notify('info', t('commandCapturePosition'))
        input.focus()
        return
      }
      const current = (): boolean => !closed() && ctx.sessions.scope(sessionId) === scope
        && (ctx.sessions.retainInfo(sessionId).getSnapshot().retainedBy.mainView ?? 0) > 0
      void insertCapture(editor, kind, input, signal, current, span).then((inserted) => {
        if (!signal.aborted && current()) {
          if (inserted) input.focus()
          else input.notify('info', t('contextChanged'))
        }
      }).catch(() => { if (!signal.aborted && current()) input.notify('error', t('contextFailed')) })
    },
    hooks: { workspaceBoot: boot },
    showConversations: () => {
      const workspaceId = boot.getSnapshot().workspaceId
      if (workspaceId === undefined || boot.getSnapshot().state !== 'ready') return
      boot.set({ state: 'loading', workspaceId })
      void ctx.uiWorkspace.openWorkspace(workspaceId).then(() => {
        if (!closed()) boot.set({ state: 'ready', workspaceId })
      }).catch(() => { if (!closed()) boot.set({ state: 'error', workspaceId }) })
    },
    openSession: (id) => { ctx.uiWorkspace.openSession(id) },
    configure: () => { editor.configure() },
    selected: (id) => { editor.selected(id) },
    retry: () => { if (boot.getSnapshot().state === 'error') { started = false; initialize() } },
    ready: () => { editor.ready() },
  })
  // Root already presents release changes without interrupting the editor draft.
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'host-release-change', priority: -100,
  }, () => null))
  ctx.slots.inject('shell.content', () => ctx.slots.register({ name: 'shell.content', priority: -100, locale: 'vscode',
    inject: (): RootInjected => ({ reload: () => { editor.reload() }, dismiss: () => { ctx.modules.entries.dismissRelease() },
      hooks: { releaseChange: ctx.modules.entries.releaseChange } }),
    children: { 'vscode.conversation': { kind: 'single', scope: 'session-maybe' } },
  }, Root))
  ctx.slots.inject('vscode.conversation', () => ctx.slots.register({
    name: 'vscode.conversation', locale: 'vscode', inject: injected,
  }, props => createElement(Conversation, props)))
}
