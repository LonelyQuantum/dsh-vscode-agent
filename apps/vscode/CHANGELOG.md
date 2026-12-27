# Change log

English | [中文](CHANGELOG.zh.md)

## Unreleased

- Adapt extension `0.0.2-rc.13` to DSH `0.4.0-rc.1`. Preserve the available width for user messages in the sidebar while adopting upstream scrolling and resize improvements for long conversations. Support workspace environments and the updated session history API on the shared backend. Keep remote files on the session execution host.
- Adapt extension `0.0.2-rc.12` to DSH `0.3.0-rc.5`. PowerShell accepts commands without a description. When a Bash or PowerShell command times out and continues in the background, the sidebar shows the output so far without inferring an exit code.
- Adapt extension `0.0.2-rc.11` to DSH `0.3.0-rc.4`. Bash can run a command without a description. The terminal card uses the command as its summary when a saved result identifies a one-shot Bash call.
- Adapt extension `0.0.2-rc.10` to DSH `0.3.0-rc.3`. Computer Use is on by default on Windows and introduces itself in the composer on first application selection. The built-in Chat preset limits tools to web search and fetch.
- Adapt extension `0.0.2-rc.9` to DSH `0.3.0-rc.2`. Bundle the Windows helper and animator for built-in Computer Use and update their `System.Text.Json` dependency to `11.0.1`.
- Adapt extension `0.0.2-rc.8` to DSH `0.3.0-rc.1` with the current model catalog, React 19, and the shared Host.

- Adapt the RC line to DSH `0.2.2-rc.5` as extension `0.0.2-rc.7`. Automatic search chooses DeepSeek server-side search for DeepSeek model routes and DeepSeek Search API for other routes.

- Adapt the RC line to DSH `0.2.2-rc.4` as extension `0.0.2-rc.6`. DeepSeek content refusals retain their explanation and token usage. Desktop LiveShare can start its tunnel worker again.

- Adapt the RC line to DSH `0.2.2-rc.3` as extension `0.0.2-rc.5`, retaining shared imported Sessions and the existing editor layout. DeepSeek chat import remains optional and uses the matching Desktop/Web entry point.

- Adapt the RC line to DSH `0.2.2-rc.2` as extension `0.0.2-rc.4`, including CSS-anchored menus and shared-bundle Office startup.

- Wait for fresh shared-backend discovery after crashes and offer Retry when file-menu preparation times out.
- Exercise composer text through native key events, including immediate typing after deletion.

- Adapt the RC line to DSH `0.2.2-rc.1` as extension `0.0.2-rc.3`, including the shared runtime, transport and editor layout qualified on Alpha3.

- Target DSH `0.2.2-alpha.3` as extension `0.0.2-alpha.3`; retain separate Alpha and RC runtime homes.
- Keep shared context menus mounted in the editor layout so attachment and file actions can open; retain the nonmodal release notice without a second focus-taking dialog.

- Adapt to DSH `0.2.2-alpha.2` as extension `0.0.2-alpha.2`, requiring external Node 24.9 or newer.
- Resolve exported Client images through exact native resource permissions and stream raw attachments up to 50 MiB without enlarging ordinary RPC frames.
- Preserve shared startup and read-only Auto teardown across the new Peer, Session and permission lifecycles.
- Adapt the Alpha development line to DSH `0.2.1-alpha.5`, retaining independent extension versioning and the RC release line.
- Show Host release changes in the editor and reload current Client startup data without stopping the shared backend.
- Preserve command labels and argument text when attaching editor context at the composer caret.
- Retain plugin-event reconnect and cancellation on the shell HMR Fetch path, with bounded buffering and explicit terminal failures.
- Fix view replacement during asynchronous startup; retain one runtime and transport, cancel queued opens on stop, and ignore superseded view disposal.

## 0.0.2-alpha.1 — 2026-10-13

- Port the RC extension to DSH `0.2.1-alpha.2`, retaining independent shared startup, native provider configuration and editor context.
- Adopt alpha’s startup authority and preset-service APIs; preserve its working-directory service, structured drafts and Session projections.
- Keep extension versions independent of DSH, with separate `alpha.N` and `rc.N` prerelease sequences; include both versions in VSIX filenames.
- Offer provider-declared model choices during first-key configuration and preserve existing model capabilities.
- Keep API configuration on the Agent view title key action and remove the duplicate composer-footer button.

## 0.0.1 — 2026-10-11

- Configure shared credentials, endpoints and default models through native inputs without opening Desktop or automatically testing a provider.
- Add shared/isolated identification and scoped recovery controls; preserve history and other native clients' leases.
- Resolve native file links from contained Session subdirectories and verify V3-to-V4 shared migration without rewriting predecessors.
- Adapt the RC line to DSH `0.2.0-rc.2`, preserving the extension development version `0.0.1`.
- Preserve Desktop login-shell preparation and pass the selected runtime version during shared cold startup.
- Disable product analytics only for newly initialized community shared profiles; preserve existing policy and document separate feedback telemetry.
- Use shared theme tokens and qualify editor navigation, tool groups, and portable context replay against RC.

- Add community identification, public installation guidance, privacy disclosure and package metadata.
- Set the community author and intended publisher to `LonelyQuantum`; keep the extension version at `0.0.1` and document migration from the local preview identity.
- Include a PNG icon, license notices and a SHA-256 sidecar in the packaging workflow.
- Include bilingual security guidance and the community repository's private vulnerability-reporting channel.
- Validate release files and reject the local publisher placeholder when checking Marketplace preparation.

- Let either Desktop or VS Code initialize and start the shared backend without opening Desktop first.
- Preserve one backend per home, shared provider configuration and durable conversations across cold restart and crash recovery.
- Keep explicit isolated mode and Desktop-only Office/Python resources separate from the extension's core runtime.
