/** Browser-to-editor operations exclude credentials and arbitrary command execution. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { WorkspaceId } from '@deepseek-ai/dsh-workspace/types'
import type { TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { HostObservable, InjectFace, PropsLocale, PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { VscodeKey } from './locales.ts'

/** Editor actions that can capture context; no arbitrary file-read verb. */
export type CaptureKind = 'file' | 'selection' | 'problems'

/** Editor carrier installed before Client boot. */
export interface EditorBridge {
  /** Open a workspace file. @param cwd Viewed Session directory. @param path File path. @param line One-based location. */
  openFile(cwd: string, path: string, line?: number): void
  /** Review captured versions. @param sessionId Capture owner. @param seq Announcing event. @param index Summary file index. */
  openChanges(sessionId: string, seq: number, index: number): void
  /** Capture current editor state. @param kind Explicit action. @param signal View lifetime. @returns Immutable text and chip label. */
  capture(kind: CaptureKind, signal: AbortSignal): Promise<{ label: string; text: string }>
  /** Open read-only captured text. @param text Exact snapshot, not a path to read. */
  preview(text: string): void
  /** Return the workspace selected by the Extension Host. @returns Absolute execution directory. */
  workspace(): string
  /** Open native API source selection without exposing credentials to the Client. */
  configure(): void
  /** Reload only the editor page from current Host data; keep the backend lease and tasks. */
  reload(): void
  /** Persist a selection, never conversation contents. @param id Selected Session id. */
  selected(id: string): void
  /** Read the carrier's selection. @returns Saved id, subject to workspace membership verification. */
  lastSession(): string | undefined
  /** Report mounted editor presentation to the carrier. */
  ready(): void
}

/** Workspace initialization is view state, not a Session mirror. */
export interface WorkspaceBoot {
  state: 'loading' | 'ready' | 'error'
  workspaceId?: WorkspaceId
}

/** Callbacks and the one private startup observable bound by the renderer. */
export type EditorInjected = {
  /**
   * Attach to this Session's unchanged draft.
   * @param kind Explicit action.
   * @param signal View lifetime.
   * @param span Composer-owned insertion coordinates.
   */
  capture(kind: CaptureKind, signal: AbortSignal, span: TokenSpan): void
  hooks: { workspaceBoot: HostObservable<WorkspaceBoot> }
  /** Return to the workspace list and its blank draft without stopping other Sessions. */
  showConversations(): void
  /** Select one listed Session. @param id Workspace member selected by the user. */
  openSession(id: SessionId): void
  /** Open native credential setup. */
  configure(): void
  /** Persist the current selection in the carrier. @param id Selected Session id. */
  selected(id: SessionId): void
  /** Retry a failed workspace initialization. */
  retry(): void
  /** Report that editor presentation mounted. */
  ready(): void
}

/** Factory and Session inputs remain framework-derived. */
export type EditorProps = PropsRuntime<'vscode.conversation'> & PropsRenderFactories & PropsLocale<'vscode'> & InjectFace<EditorInjected>

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface SlotMap {
    /** Single editor conversation with the existing main Session binding. */
    'vscode.conversation': { kind: 'single'; scope: 'session-maybe' }
  }
  interface LocaleNamespaceMap {
    /** Editor-owned conversation chrome. */
    vscode: VscodeKey
  }
}

declare global {
  var __DSH_VSCODE__: EditorBridge | undefined
}
