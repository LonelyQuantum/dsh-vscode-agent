/** Private VS Code child: all application behavior starts through the shared dsh profile runner. */
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

async function main() {
  const [major, minor, patch] = process.versions.node.split('.').map(Number)
  const currentLts = major === 24 && (minor > 22 || (minor === 22 && patch >= 3))
  const currentRelease = major > 26 || (major === 26 && (minor > 13 || (minor === 13 && patch >= 1)))
  if (!(currentLts || currentRelease)) throw new Error('DSH requires Node ^24.22.3 or >=26.13.1. Configure dsh.nodePath.')
  if (!process.connected) throw new Error('VS Code runtime requires its owning IPC channel')
  const installation = process.argv[2]
  const version = process.argv[3]
  const home = process.env.DSH_HOME
  if (!installation || !home) throw new Error('VS Code runtime requires an installation and isolated DSH_HOME')
  const manifest = JSON.parse(readFileSync(join(installation, 'package.json'), 'utf8'))
  if (manifest.name !== '@deepseek-ai/dsh' || manifest.version !== version) throw new Error('DSH runtime version mismatch')
  const require = createRequire(join(installation, 'package.json'))
  const { withFileLock } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-atomic-write')).href)
  let acquired = false
  try {
    await withFileLock(join(home, 'vscode-runtime'), async () => {
      acquired = true
      await run(installation, home, require)
    }, { waitMs: 0 })
  } catch (error) {
    if (acquired) throw error
    if (process.connected) process.send({ type: 'ownership' }, () => process.disconnect())
    process.exitCode = 1
  }
}

async function run(installation, home, require) {
  const { runProfile, initializeProfileFromDefault } = await import(pathToFileURL(join(installation, 'lib/profile-boot.js')).href)
  const { loadLayeredEnv } = await import(pathToFileURL(require.resolve('@deepseek-ai/dsh-app-boot')).href)
  if (!existsSync(join(home, 'profiles/vscode'))) initializeProfileFromDefault('vscode', 'web', home)
  const profilePath = join(home, 'profiles/vscode/package.json')
  const profile = JSON.parse(readFileSync(profilePath, 'utf8'))
  if (!profile.dsh.profile.bundles.includes('@deepseek-ai/dsh-vscode-app')) {
    profile.dsh.profile.bundles.push('@deepseek-ai/dsh-vscode-app')
    writeFileSync(profilePath, JSON.stringify(profile, null, 2) + '\n')
  }
  const application = runProfile({ environment: loadLayeredEnv('dsh'), profile: 'vscode',
    patchFiles: [], args: ['--no-open', '--host', '127.0.0.1', '--port', '0'] })
  let stopping
  let finished
  const stopped = new Promise(resolve => { finished = resolve })
  const stop = () => stopping ??= (async () => {
    const running = await application.catch(() => undefined)
    await running?.shutdown.shutdown(0)
    if (process.connected) process.disconnect()
    finished()
  })()
  process.on('message', message => {
    if (message?.type === 'shutdown') void stop()
    else if (message?.type === 'read-boot' && Number.isSafeInteger(message.id)) {
      void application.then(({ ctx }) => {
        if (!stopping && process.connected) process.send({ type: 'boot', id: message.id,
          injections: ctx.webServer.collectIndexInjections(ctx.connection.browserPeer) }, () => { /* Parent disconnect owns profile shutdown. */ })
      }).catch(() => {
        if (process.connected) process.send({ type: 'boot', id: message.id }, () => { /* Parent disconnect owns profile shutdown. */ })
      })
    }
  })
  process.once('disconnect', () => { void stop() })
  if (!process.connected) void stop()
  const { ctx } = await application
  if (!stopping && process.connected) {
    const entries = []
    ctx.emit(ctx.webServer, 'webserver/entry-url', `${ctx.webServer.protocol}//127.0.0.1:${ctx.webServer.port}/`, entries)
    const entry = entries.find(candidate => candidate.label === 'dsh web')
    if (entry === undefined) throw new Error('VS Code Host requires the token authentication provider')
    process.send({ type: 'ready', url: entry.url, injections: ctx.webServer.collectIndexInjections(ctx.connection.browserPeer) })
  }
  await stopped
}

main().catch(() => {
  // Diagnostics can contain environment credentials; the parent receives only a fixed failure code.
  if (process.connected) process.send({ type: 'fatal' }, () => process.disconnect())
  process.exitCode = 1
})
