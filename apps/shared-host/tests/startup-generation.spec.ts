/** A launcher waits for its child's fresh discovery generation before authenticating. */
import { ChildProcess } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { acquireSharedHost, SharedHostClient, SharedHostError } from '../src/client.ts'
import * as files from '../src/files.ts'

const state = vi.hoisted(() => ({ spawn: vi.fn() }))
vi.mock('node:child_process', async importOriginal => ({
  ...await importOriginal<typeof import('node:child_process')>(), spawn: state.spawn,
}))
afterEach(() => { vi.restoreAllMocks(); state.spawn.mockReset() })

it.each([false, true])('waits for fresh discovery with reused child PID %s and refuses a failed fresh handshake', async (reusedPid) => {
  const home = await mkdtemp(join(tmpdir(), 'dsh-discovery-generation-'))
  const child = new ChildProcess()
  const childPid = 4242
  Object.defineProperty(child, 'pid', { value: childPid })
  vi.spyOn(child, 'unref').mockImplementation(() => {})
  const kill = vi.spyOn(child, 'kill').mockImplementation(() => {
    queueMicrotask(() => { child.emit('close', 0, null) })
    return true
  })
  state.spawn.mockReturnValue(child)
  const staleRead = Promise.withResolvers<undefined>()
  const foreignRead = Promise.withResolvers<undefined>()
  const staleGeneration = Promise.withResolvers<undefined>()
  const foreignGeneration = Promise.withResolvers<undefined>()
  const freshRefusal = new SharedHostError('Fresh generation handshake refused')
  let acquisition: Promise<unknown> | undefined
  try {
    const directory = await files.controlDirectory(home)
    const path = join(directory, 'endpoint.json')
    const stale = { protocol: 1 as const, version: 'fixture', port: 49152,
      pid: reusedPid ? childPid : childPid - 1, token: 'a'.repeat(64) }
    const foreign = { ...stale, pid: childPid + 1, token: 'b'.repeat(64) }
    const fresh = { ...stale, pid: childPid, token: 'c'.repeat(64) }
    await files.writeRecord(path, stale)
    const readRecord = files.readRecord
    vi.spyOn(files, 'readRecord').mockImplementation(async (recordPath) => {
      const value = await readRecord(recordPath)
      if (recordPath === path && state.spawn.mock.calls.length > 0) {
        const endpoint = files.parseEndpoint(value)
        if (endpoint?.token === stale.token) { staleRead.resolve(undefined); await staleGeneration.promise }
        if (endpoint?.token === foreign.token) { foreignRead.resolve(undefined); await foreignGeneration.promise }
      }
      return value
    })
    const connect = vi.spyOn(SharedHostClient, 'connect').mockImplementation(async (endpoint) => {
      if (state.spawn.mock.calls.length === 0) return undefined
      if (endpoint?.token !== fresh.token) throw new SharedHostError('Obsolete generation reached authentication')
      throw freshRefusal
    })
    acquisition = acquireSharedHost({ home, version: 'fixture', role: 'vscode',
      launch: { protocol: 1, version: 'fixture', node: process.execPath, runtime: home } })
    const settled = acquisition.catch((error: unknown) => error)
    await Promise.race([staleRead.promise, settled.then((error) => { throw error })])
    await files.writeRecord(path, foreign)
    staleGeneration.resolve(undefined)
    await Promise.race([foreignRead.promise, settled.then((error) => { throw error })])
    expect(connect).toHaveBeenCalledTimes(1)
    await files.writeRecord(path, fresh)
    foreignGeneration.resolve(undefined)
    expect(await settled).toBe(freshRefusal)
    expect(connect).toHaveBeenCalledTimes(2)
    expect(connect.mock.calls.at(-1)?.[0]).toEqual(fresh)
    expect(kill).toHaveBeenCalledWith('SIGTERM')
  } finally {
    staleGeneration.resolve(undefined)
    foreignGeneration.resolve(undefined)
    await acquisition?.catch(() => {})
    await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  }
})
