/** Desktop lifecycle adapter for the home-wide shared backend. */
import { acquireSharedHost, type SharedLaunch, type SharedHostClient } from '@deepseek-ai/dsh-shared-host/client'
import type { PlatformSession } from '@deepseek-ai/dsh-deepseek-account'
import { isDesktopHostEvent, type DesktopHostReady, type DesktopQuitInspection } from './host-process.ts'
import { parsePluginOperationRecord, type PluginOperationRecord } from '@deepseek-ai/dsh-plugin-manager/diagnostic'

/** Desktop supplies its runtime and optional Office payload when it starts the shared profile. */
export interface SharedDesktopOptions {
  home: string
  version: string
  launch: SharedLaunch
  inspectPort?: number | undefined
  /** Login-shell environment used only when Desktop owns the cold launch. */
  environment?: NodeJS.ProcessEnv | undefined
  prepare(): Promise<void>
  failure(error: Error): void
  platformSession(session: PlatformSession | null): void
  pluginOperation?(record: PluginOperationRecord): void
}

/** Releasing the Desktop lease preserves backend work while VS Code is attached. */
export class SharedDesktopHost {
  private pending: Promise<SharedHostClient> | undefined
  private client: SharedHostClient | undefined
  private stopping: Promise<void> | undefined
  private closed = false
  /** @param options Desktop-owned home, launch facts, and shell callbacks. */
  constructor(private readonly options: SharedDesktopOptions) {}

  /** Acquire one shared lease. @returns Authenticated boot data for the native shell. */
  async start(): Promise<DesktopHostReady> {
    if (this.closed) throw new Error('Desktop backend attachment is closed')
    const options = this.options
    this.pending ??= acquireSharedHost({ home: options.home, version: options.version, role: 'desktop',
      launch: options.launch, inspectPort: options.inspectPort, environment: options.environment,
      prepare: () => options.prepare(), platformSession: (session) => {
        const event = { type: 'platform-session', session }
        if (!isDesktopHostEvent(event)) {
          options.failure(new Error('Shared backend sent an invalid platform session')); return
        }
        if (!this.closed) options.platformSession(event.session)
      }, pluginOperation: (record) => {
        const parsed = parsePluginOperationRecord(record)
        if (this.closed || parsed === undefined) return
        try { options.pluginOperation?.(parsed) }
        catch (_error) { console.error('Desktop operation journal rejected a diagnostic record') }
      } })
    const client = await this.pending
    this.client = client
    // stop() can close this carrier while native acquisition is pending.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (this.closed) { await client.close(); throw new Error('Desktop startup was cancelled') }
    client.onExit(() => { if (!this.closed) options.failure(new Error('Shared backend disconnected; reopen Desktop to reconnect')) })
    try {
      const launch = new URL(client.ready.url)
      if (launch.protocol !== 'http:' || launch.hostname !== '127.0.0.1' || !launch.port
        || launch.username || launch.password) throw new Error('Shared Desktop Host requires owned loopback HTTP')
      const response = await fetch(launch, { redirect: 'manual', signal: AbortSignal.timeout(15_000) })
      const authenticationCookie = response.headers.get('set-cookie')?.split(';')[0]
      await response.body?.cancel()
      if (response.status !== 303 || !authenticationCookie) throw new Error('Shared Desktop authentication failed')
      if (this.closed) throw new Error('Desktop startup was cancelled')
      return { ...client.ready, url: launch.origin + '/', authenticationCookie }
    } catch (error) {
      await client.close()
      throw error
    }
  }

  /** Inspect or reserve exclusive update access. @param action Update operation. @returns The active task kind, or null when idle. */
  async updateTasks(action: 'inspect' | 'lock' | 'unlock'): Promise<'session' | 'background' | null> {
    if (!this.client) throw new Error('Shared backend is unavailable')
    const result = await this.client.control(action === 'inspect' ? 'inspect-update' : action === 'lock' ? 'lock-update' : 'unlock-update')
    if (result !== 'session' && result !== 'background' && result !== null) throw new Error('Invalid shared backend update response')
    return result
  }

  /** Inspect work that quitting the last client interrupts. @returns Product-owned task facts. */
  async inspectQuit(): Promise<DesktopQuitInspection> {
    const result = await this.client?.control('inspect-quit')
    if (typeof result !== 'object' || result === null || !('activeTasks' in result) || typeof result.activeTasks !== 'boolean'
      || !('scheduledTasks' in result) || typeof result.scheduledTasks !== 'boolean') throw new Error('Invalid shared backend quit response')
    return { activeTasks: result.activeTasks, scheduledTasks: result.scheduledTasks }
  }

  /** Authorize one native drag. @param address Session resource. @param signal Caller cancellation. @returns Authorized local resource. */
  async resolveDragResource(address: string, signal?: AbortSignal): Promise<{ path: string; sha256: string; size: number } | null> {
    signal?.throwIfAborted()
    if (!this.client) throw new Error('Shared backend is unavailable')
    const result = await this.client.control('resolve-file-drag', address)
    signal?.throwIfAborted()
    if (result === null) return null
    if (typeof result !== 'object' || !('path' in result) || typeof result.path !== 'string'
      || !('sha256' in result) || typeof result.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(result.sha256)
      || !('size' in result) || typeof result.size !== 'number' || !Number.isSafeInteger(result.size) || result.size < 0) {
      throw new Error('Invalid file drag resource')
    }
    return { path: result.path, sha256: result.sha256, size: result.size }
  }

  /** Release the Desktop lease. @param exclusive Require sole ownership for installation. @returns Socket and pending-start cleanup. */
  stop(exclusive = false): Promise<void> {
    this.closed = true
    return this.stopping ??= (async () => {
      const client = this.client ?? await this.pending?.catch(() => undefined)
      try { await client?.close(exclusive) } catch (error) {
        if (exclusive) { this.closed = false; this.stopping = undefined }
        throw error
      } finally { if (this.closed) this.options.platformSession(null) }
    })()
  }
}
