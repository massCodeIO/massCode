---
title: massCode vs Bruno
titleTemplate: false
description: "Compare massCode and Bruno for local API testing, CLI automation, authentication, and collection imports. See where their workflows differ."
---

[Home](/) / [Compare](/compare/) / massCode vs Bruno

# massCode vs Bruno

[Bruno](https://github.com/usebruno/bruno) and massCode both keep API work local, work offline, and let you use your own files and Git workflow. If you are considering a Bruno alternative, the main question is whether you want a dedicated API client or API testing inside a broader developer workspace.

Bruno focuses on API collections, testing, and command-line automation. massCode's [HTTP space](/documentation/http/) combines saved requests, environments, assertions, JavaScript tests, a desktop [Folder Runner](/documentation/http/runner), and a standalone [CLI Runner](/documentation/http/cli) (`@masscode/cli`) with snippets, notes, and tasks. Local-first storage is common ground; the surrounding workflow is the difference.

[Try massCode](/download/): import one collection, run a short request flow, and keep the related code and notes alongside it.

## At a glance

| | massCode | Bruno |
| --- | --- | --- |
| Category | Developer workspace with an API client | Dedicated API client |
| License | Open source (AGPL v3) | Open-source core (MIT); paid editions |
| Pricing | Free | Free core features and paid enhancements |
| Local-first / offline | Yes | Yes |
| Account for local API work | Not required | Not required |
| Collection files | Markdown with YAML frontmatter in a vault | Local collections, including native `.bru` files |
| Platforms | macOS, Windows, Linux, CLI (`@masscode/cli`) | macOS, Windows, Linux, CLI |
| Protocols | HTTP, Server-Sent Events (SSE), GraphQL (POST queries/mutations with schema introspection), WebSocket text/JSON | HTTP, GraphQL, gRPC, [WebSocket](https://docs.usebruno.com/send-requests/websocket/overview) |
| Tests and scripts | Assertions, extraction, trusted pre-request/post-response JavaScript | Assertions, JavaScript tests and scripts |
| Sequential runs | Desktop Folder Runner + standalone [CLI Runner](/documentation/http/cli) (`@masscode/cli`) with isolated variables | Collection Runner and CLI |
| CLI / CI automation | Yes — [`@masscode/cli`](/documentation/http/cli) (declarative HTTP/GraphQL workflows, JSON report, read-only vault; JS scripts desktop-only in v1) | Yes |
| Authentication | Inherited auth, Basic, Bearer, API Key (header or query), OAuth 2.0 (Client Credentials & PKCE), and AWS Signature v4 | Broader built-in options (additional OAuth 2.0 grants, Digest, NTLM) |
| Variables | Collection/folder variables, environments, local secrets, Session extraction and inspector | Environments and scripting variables |
| AI & MCP | Optional BYOK / local [AI Assistant](/documentation/ai) + built-in local [MCP server](/documentation/mcp/) (`+ @masscode/mcp-bridge` for stdio) across Code, Notes, and HTTP | Separate AI integrations; check current paid edition features |
| Other workspaces | Snippets, notes, tasks, math, drawings, tools | API-focused |

Bruno documents its [local collection model](https://docs.usebruno.com/get-started/bruno-basics/create-a-collection) and [MIT core license](https://github.com/usebruno/bruno/blob/main/license.md). HTTP, GraphQL, gRPC, scripting, and testing are included in its free offering; see [Bruno pricing](https://www.usebruno.com/pricing) for current paid enhancements. massCode capabilities updated December 17, 2026.

## Where massCode fits better

massCode is the stronger choice when you want local API testing inside your full developer workspace—with zero paid tiers and built-in AI/MCP tooling.

- **Requests alongside the rest of your project context.** Keep API examples near [snippets](/documentation/code/library), [notes](/documentation/notes/), and [tasks](/documentation/notes/tasks), with calculations, drawings, and developer tools available in the same app. Link directly from Notes to any saved endpoint with `[[internal links]]`.
- **A shared Markdown Vault.** HTTP requests use the same [local storage](/documentation/storage) and folder-based backup or sync workflow as the rest of your massCode content.
- **Built-in BYOK AI Assistant and local MCP server.** Use your own cloud API key or local models (Ollama, LM Studio) in [AI Assistant](/documentation/ai) to run collections with confirmation and document failures in Notes, or connect Antigravity, Claude Code, Codex, Cursor, VS Code Copilot, and any other MCP-compatible client through the built-in local [MCP server](/documentation/mcp/).
- **Code ready to reuse.** Generate [request snippets](/documentation/http/requests#code-generation) for cURL, JavaScript, Python, and other clients (29 generators across 20 languages), then keep useful code in your snippet library.

<img class="screenshot" :src="withBase('/http-overview.png')" alt="massCode HTTP space showing collections, environments, and response inspection">

### API tools in the workspace

- **Reusable collection setup.** Define shared [auth, headers, variables, scripts, and checks](/documentation/http/collections) at collection or folder level. Requests inherit that setup and can override auth and headers.
- **Local and CI request flows.** Check responses with [assertions and extraction](/documentation/http/tests), add trusted [JavaScript tests](/documentation/http/scripts), run saved requests in the desktop [Folder Runner](/documentation/http/runner), or automate declarative collections in CI with [CLI Runner](/documentation/http/cli) (`@masscode/cli`). The [variables inspector](/documentation/http/environments#session-variables-and-inspector) helps track environment and temporary Session values while sending requests manually.
- **Request debugging.** Inspect [saved request and response snapshots](/documentation/http/responses), view network traffic in [Console](/documentation/http/debugging), and manage cookies and per-request transport settings.

## Where Bruno fits better

Bruno is the stronger choice when you need a dedicated API client with scripted CLI runs, broader auth/protocols, or native `.bru` repository workflows.

- **Scripted CLI automation beyond declarative runs.** Bruno's [Collection Runner and CLI](https://docs.usebruno.com/get-started/bruno-basics/run-a-collection) run JavaScript tests and native `.bru` collections in CI/CD pipelines. massCode runs up to 500 HTTP/GraphQL requests in desktop [Folder Runner](/documentation/http/runner) and provides [`@masscode/cli`](/documentation/http/cli) for declarative HTTP/GraphQL CI runs (read-only vault, `--secret`, `--json`), while JavaScript scripts, OAuth 2.0, binary/file bodies remain desktop-only in v1, with no mock servers or scheduled monitors.
- **Broader authentication and protocols.** Bruno provides [built-in authentication options](https://docs.usebruno.com/v2/auth/overview) such as additional OAuth 2.0 grants, Digest, and NTLM, plus gRPC and full GraphQL/WebSocket workflows. massCode provides inherited auth, Basic, Bearer, API Key, OAuth 2.0 (Client Credentials & PKCE), and AWS Signature v4 without gRPC or those additional enterprise auth schemes, supports [GraphQL](/documentation/http/graphql) POST queries/mutations with on-demand schema introspection (without subscriptions), and keeps [WebSocket](/documentation/http/websocket) separate from tests and Folder Runner.
- **Dedicated `.bru` repository workflows.** If API collections are the whole job, Bruno keeps them in native `.bru` files without surrounding spaces. In massCode, requests, scripts, and regular variables are plain `.md`/YAML text—keep credentials in OS-encrypted [secret variables](/documentation/http/environments#secret-variables) stored locally outside the vault (Linux requires a supported keyring).

## Migrating from Bruno to massCode

Export a Bruno collection as **OpenCollection YAML** or an **OpenCollection ZIP** archive, then select it in massCode's HTTP import dialog. Native `.bru` files and ZIP archives containing `.bru` files are not supported import formats. Individual requests can also be imported directly from cURL commands; see [Importing cURL Commands](/documentation/http/importing#importing-curl-commands).

Preview shows imported items and compatibility warnings. Supported declarative assertions and a limited subset of scripts are converted to massCode rules and its `mc` API. Unsupported active scripts block the affected request until you adapt the code and remove the blocker. Imported code requires explicit local trust before execution; trust alone does not fix incompatible scripts.

Review inherited auth on each request; imported API keys become header or query entries. Bruno GraphQL bodies import as JSON with a warning. Collection variables may become a separate environment, and inherited scripts are copied into requests. Select the environment you need, protect credentials, and verify a complete flow before using Folder Runner. See [Importing HTTP Collections](/documentation/http/importing#moving-from-postman-or-bruno) for export steps and compatibility details. Keep your original Bruno collection: importing creates new massCode items rather than a live link to those files.

## Who should pick which

- Pick **Bruno** if you want a dedicated local-first API client, native `.bru` repository collections, broader built-in auth, and a CLI that executes JavaScript test scripts in CI.
- Pick **massCode** if you want local API testing inside the same free workspace as your snippets, notes, and tasks.
- **Use both** if Bruno runs your project's API suite while massCode stores request examples and implementation context.

## Frequently asked questions

### Is massCode an open-source Bruno alternative?

Yes, for local API development inside a broader workspace. massCode is free under [AGPL v3](https://github.com/massCodeIO/massCode/blob/main/LICENSE), while Bruno's core is MIT-licensed. Both are local-first; choose based on workspace integration versus dedicated API tooling and CLI automation.

### Does Bruno require a cloud account?

Bruno's core API workflow is local and offline, without an account requirement. Its [repository](https://github.com/usebruno/bruno) describes its filesystem-based, Git-friendly approach. Moving to massCode does not introduce local-first storage as a new capability; it adds the surrounding developer workspace.

### Can massCode import native Bruno .bru files?

No. Export your collection as OpenCollection YAML or an OpenCollection ZIP first. Review the [import guide](/documentation/http/importing) for supported assertions, script conversion, and migration limits.

### Can massCode run API tests like Bruno?

massCode supports response assertions, extraction, trusted JavaScript tests, sequential desktop runs in [Folder Runner](/documentation/http/runner), and declarative HTTP/GraphQL CI runs via [`@masscode/cli`](/documentation/http/cli). Bruno's CLI additionally executes JavaScript tests against native `.bru` collections, and the two scripting APIs differ, so imported tests may need adaptation.

## Try massCode

[Download massCode](/download/) and try an exported Bruno collection alongside your project notes and snippets. For the cloud-platform comparison, see [massCode vs Postman](/compare/postman).

## Related comparisons

- [massCode vs Postman](/compare/postman)
- [massCode vs Yaak](/compare/yaak)
- [All comparisons](/compare/)

<script setup lang="ts">
import { withBase } from 'vitepress'
</script>
