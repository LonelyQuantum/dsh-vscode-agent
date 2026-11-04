---
description: "Single-column DSH conversations for the VS Code carrier; read this for workspace selection, history, and shared Conversation composition."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-vscode

English | [中文](README.zh.md)

## Summary

Open the current workspace's conversation list in a narrow editor sidebar. Send a message from the list to begin a conversation, or select a previous conversation to continue it. The upper-left back button returns to the list without stopping running tasks. Messages and input controls use the shared Conversation implementation. This presentation requires the VS Code carrier; ordinary Web and Desktop profiles retain their layouts.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Opening the plugin shows the current workspace's nonblank, unarchived conversations above a bottom-docked new-message composer. If none exist, it shows all conversations instead. Sending starts a conversation in the current workspace. The back button selects that workspace's blank draft; it neither stops background work nor sends subsequent input to the previous conversation. Reopening a listed conversation restores its transcript and unsent draft. Reloading starts at the list rather than restoring the last conversation.

Messages can use the full transcript width with 12 px side clearance in narrow editor columns. The native carrier supplies VS Code colors for messages, input, menus, code, and scrollbars. Editor theme classes select non-persistent light/dark registry entries, including high-contrast variants, so shared cards use the matching palette without changing saved DSH theme preferences. Ordinary browser compositions retain their own theme.

Sent user messages use the shared content and text Factories, including the [credential display mask](../ui-secret-mask/README.md) when mounted by the Web bundle. Masking does not remove secrets from copied text, model input, or Session storage.

Conversation rows use the shared DSH radius and focus-ring tokens, including keyboard focus and pointer-modality suppression.

The [Web bundle](../../bundle/web-app/README.md) mounts this row for the [VS Code preview](../../../apps/vscode/README.md), including shared Desktop-profile clients. It activates only when the native editor bridge is present; ordinary browser and Desktop documents retain their existing layout. No plugin configuration is required:

```yaml
- name: '@deepseek-ai/dsh-client-ui-vscode'
```

The carrier supplies its trusted local workspace before Client boot. Both list modes exclude archived Sessions, blank drafts, and delegated agents. Its composer uses the shared workspace navigation policy, including reuse of an existing blank Session. The Agent view's upper-right key action opens native API configuration; the bottom toolbar has no API settings button. No key enters this Client plugin.

The composer's plus menu opens the shared file picker for file and image attachments. The bottom toolbar captures selected text or Problems explicitly, without separate file, History, or new-conversation buttons. Each editor-reference chip contains the carrier's immutable snapshot; clicking it opens a read-only preview of the exact submitted text. Copying or restoring the draft preserves that text. Capture is rejected if the draft revision changes, navigation starts, the Session changes, or the view closes before it finishes.

Captures insert at the composer caret without replacing selected draft text. A command label must remain first; if the caret precedes it, move the caret after the label when prompted, then attach again.

When the connected Host announces another release, an editor notice offers **Not now** or **Reload DSH view** without taking input focus. The shared module system keeps the loaded plugin graph unchanged until reload, including when only the build commit differs. Reload reads current startup data and replaces only the editor page; it keeps the native backend lease and running tasks. The list reopens, and selecting a conversation restores its unsent structured draft, including command and editor-reference chips. Dismissing the notice does not make a different release's plugins safe to load.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The plugin selects a higher-priority `shell.content` occupant while retaining the Web layout's declarations and services. The shared root keeps `shell.overlay` mounted, so context menus and file actions remain available in the editor. The plugin replaces only the `host-release-change` overlay cell with empty content; its nonmodal release notice preserves input focus. Its session-optional child renders `conversation.content`; it does not duplicate Session projection, tool rendering, or the composer. Startup waits for both remote baselines before resolving workspace membership. Disposal detaches subscriptions and prevents a late workspace result from changing navigation. Failed startup remains visible until retry.

The carrier stores only the selected Session id in Webview state. The Session controller remains authoritative for conversation data. See [registration](src/client/index.ts) and [presentation](src/client/Conversation.tsx).

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Conversation](../ui-conversation/README.md) — shared content and input.
- [Workspace navigation](../ui-workspace/README.md) — Session creation and selection.
- [Slot architecture](../../../docs/subsystems/slots.md) — declarations and factories.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through the [editor carrier's explicit snapshots](../../../apps/vscode/README.md#editor-context), serialized unchanged into the shared composer's logged user input.

#### KV Cache effect

Only submitted snapshots add user-input tokens; capture and preview alone send nothing to the model. Existing request prefixes are unchanged.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

The editor carrier defines the supported workspace types.

- Native files are admitted only inside the carrier's workspace; captured diffs require the original live Host Session.
- No independent settings panel is rendered; credential setup uses the carrier's native command.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
