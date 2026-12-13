/** Native Desktop lease cleanup preserves a refused exclusive attachment. */
import { afterEach, expect, it, vi } from 'vitest'
import { tmpdir } from 'node:os'
import { SharedDesktopHost } from '../src/shared-host.ts'

const fixture = vi.hoisted(() => ({
  ready: { url: 'http://127.0.0.1:49152/?token=fixture', injections: [], pid: 123 },
  close: vi.fn(async (_exclusive?: boolean) => {}),
  onExit: vi.fn(() => () => {}),
  acquire: vi.fn(),
}))
vi.mock('@deepseek-ai/dsh-shared-host/client', () => ({ acquireSharedHost: async (options: object) => {
  fixture.acquire(options)
  return fixture
} }))

afterEach(() => { vi.restoreAllMocks() })

it('keeps the attachment usable when exclusive release is refused', async () => {
  const exchange = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    new Response(null, { status: 303, headers: { 'set-cookie': 'dsh-auth-fixture=value; HttpOnly' } }))
  const expected = { ...fixture.ready, url: 'http://127.0.0.1:49152/', authenticationCookie: 'dsh-auth-fixture=value' }
  const platformSession = vi.fn()
  const environment = { DSH_TEST_LOGIN_ENV: 'fixture-only' }
  const host = new SharedDesktopHost({ home: tmpdir(), version: 'fixture',
    environment,
    launch: { protocol: 1, version: 'fixture', node: tmpdir(), runtime: tmpdir(), primaryRuntime: tmpdir() },
    prepare: async () => {}, failure: vi.fn(), platformSession })
  expect(await host.start()).toEqual(expected)
  expect(exchange).toHaveBeenCalledWith(new URL(fixture.ready.url), expect.objectContaining({ redirect: 'manual' }))
  expect(fixture.acquire).toHaveBeenCalledWith(expect.objectContaining({ environment }))
  fixture.close.mockRejectedValueOnce(new Error('Another client remains'))
  await expect(host.stop(true)).rejects.toThrow('Another client remains')
  expect(platformSession).not.toHaveBeenCalled()
  expect(await host.start()).toEqual(expected)
  await host.stop(true)
  expect(platformSession).toHaveBeenCalledWith(null)
  await expect(host.start()).rejects.toThrow('closed')
})
