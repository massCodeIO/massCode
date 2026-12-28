<p align="center">
  <img src="./.github/assets/logo.png" alt="massCode" width="140">
</p>

<h1 align="center">massCode</h1>

<p align="center">
  <strong>Local-first developer workspace — code snippets, notes, HTTP client, math, drawings, and dev tools in one app.</strong>
</p>

<p align="center">
  Free, open-source, and stored locally as plain <code>.md</code> files you own — with a built-in local MCP server for Antigravity, Claude Code, Codex, Cursor, VS Code Copilot, and any other MCP-compatible client.
</p>

<p align="center">
  <img alt="GitHub package.json version" src="https://img.shields.io/github/package-json/v/massCodeIO/massCode">
  <img alt="GitHub stars" src="https://img.shields.io/github/stars/massCodeIO/massCode?style=flat">
  <img alt="GitHub All Releases" src="https://img.shields.io/github/downloads/massCodeIO/massCode/total">
  <img alt="GitHub" src="https://img.shields.io/github/license/massCodeIO/massCode">
</p>

<p align="center">
  <a href="https://masscode.io/download/">Download</a> &nbsp;|&nbsp;
  <a href="https://masscode.io/documentation/">Documentation</a> &nbsp;|&nbsp;
  <a href="https://masscode.io/documentation/mcp/">MCP Setup</a> &nbsp;|&nbsp;
  <a href="https://github.com/massCodeIO/massCode/releases">Releases</a> &nbsp;|&nbsp;
  <a href="https://www.reddit.com/r/massCode/">Community</a>
</p>

<p align="center">
  Extensions:
  <a href="https://marketplace.visualstudio.com/items?itemName=AntonReshetov.masscode-assistant">VS Code</a> ·
  <a href="https://www.raycast.com/antonreshetov/masscode">Raycast</a> ·
  <a href="https://chromewebstore.google.com/detail/masscode-clipper/fkaaogdifollkhjbfoabbiocecehaaii">Chrome Clipper</a>
</p>

<p align="center">
  <sub>Available for macOS, Windows, and Linux</sub>
</p>

<p align="center">
  <a href="https://apps.apple.com/app/id6850101128">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./.github/assets/app-store-badge-white.svg">
      <img src="./.github/assets/app-store-badge-black.svg" alt="Download on the App Store" height="40">
    </picture>
  </a>
  <br>
  <sub>Companion app for iPhone &amp; iPad (syncs via iCloud Drive or Files)</sub>
</p>

<!--
  DEMO VIDEO SLOT (25–30s Code -> Notes -> HTTP -> MCP walkthrough)

  1. Recommended for GitHub README (crisp H.264 MP4 with native player & scrub bar):
     Drag and drop the exported `masscode-demo.mp4` (< 10 MB on GitHub Free, 30 fps)
     directly into GitHub's README editor (or an Issue/PR comment) to generate a
     `https://github.com/user-attachments/assets/<uuid>` URL, then replace the
     preview image below with that bare URL on its own line.
     (GitHub disables autoplay on <video> tags and strips relative local .mp4 paths.)
  2. Autoplaying inline loop option:
     Export an optimized animated WebP (`.github/assets/demo.webp`) or GIF (`.github/assets/demo.gif`)
     and replace `./docs/website/public/preview.png` below with `./.github/assets/demo.webp`.
-->
<p align="center">
  <img src="./docs/website/public/preview.png" alt="massCode developer workspace showing Notes, Code Snippets with AI Assistant, and Drawings" width="840">
</p>

## One local `.md` app instead of tool sprawl

| Instead of juggling... | Use in massCode | Highlights |
| --- | --- | --- |
| Standalone snippet apps & Gists | **Code** | Multi-fragment snippets, Global Picker, 160+ languages, Prettier, JSON Visualizer, image export |
| Lightweight dev docs & wikis | **Notes & Tasks** | Live Preview, `[[wiki-links]]`, Today/Upcoming tasks, graph, Mermaid |
| Everyday API collections | **HTTP Client** | REST, GraphQL, SSE & WebSocket, envs, OS-keychain secrets, assertions, JS tests, Folder Runner |
| Ad-hoc architecture sketches | **Drawings** | Built-in Excalidraw canvas embedded directly in notes |
| Scratchpad math & converters | **Math & Dev Tools** | Natural-language calculations, live currencies/units, plus 26 offline encoders, formatters, testers & diffs |
| Copy-pasting context to AI | **MCP + BYOK AI** | Built-in local MCP server for coding agents + optional BYOK / local-model AI assistant |
| Separate mobile note/task apps | **iOS & iPadOS** | Native iPhone & iPad companion over iCloud Drive or Git — Spotlight search, interactive Tasks widgets, Siri Shortcuts, Control Center, no subscription |

---

## Local-First Workspace for AI Agents (MCP)

Connect **Antigravity**, **Claude Code**, **Codex**, **Cursor**, **VS Code Copilot**, or any other MCP-compatible client directly to your local massCode vault through the built-in MCP server. Your coding agent gets shared local context across every repository without moving your workspace to a cloud service:

- **Shared local memory across repos** — search and read snippets, Markdown notes, and their `[[wiki-links]]` directly from your agent session.
- **Live API toolbox** — create, preview, and run saved HTTP requests with your active environment and execution history, while secret values and cookies stay stored separately from the synced vault.
- **Capture & organize safely** — save solutions back into folders with tags, protect updates with revision checks, keep modifications opt-in, and rely on Trash instead of permanent deletion.
- **100% local-first** — the MCP server listens only on `127.0.0.1` (`4321` by default) with Bearer token auth, while snippets, notes, and saved requests stay plain `.md` files on disk (Git / iCloud / Syncthing friendly). For `stdio` MCP clients and registries (Antigravity, Claude Desktop, Codex, Cursor, VS Code Copilot, and others), use the `@masscode/mcp-bridge` package (`npx -y @masscode/mcp-bridge`).

See [MCP Quickstart](https://masscode.io/documentation/mcp/) · [MCP Workflows](https://masscode.io/documentation/mcp/workflows.html) · [MCP Reference](https://masscode.io/documentation/mcp/reference.html).

## Features

### Code Snippets

Use massCode as a focused snippet workspace with multi-level folders, tags, descriptions, and multi-tab fragments for organizing reusable code across projects and languages.

- 160+ syntax languages out of the box
- Integrated [Prettier](https://prettier.io) for code formatting
- Real-time HTML & CSS preview for quick prototyping
- JSON Visualizer for exploring nested structures as interactive graphs
- Export snippets as polished images with customizable themes
- System-wide [Global Picker](https://masscode.io/documentation/global-picker.html) to search snippets, switch fragments, and copy or paste into any app

### Notes

Write longer markdown documents right next to your snippets: project docs, drafts, runbooks, research notes, and personal knowledge bases.

- Task notes with status, priority, due dates, and Today / Upcoming / Completed views
- Completed task cleanup and auto-clean scheduling
- Dashboard with activity heatmap, recent notes, top linked notes, and a notes graph preview
- Editor, Live Preview, and Preview modes with editable markdown tables
- Cross-space `[[internal links]]` to notes, snippets, and HTTP requests, plus planned placeholders for items you plan to create later
- Note inspector with section navigation and reordering, link filters, and grouped callouts
- Fullscreen notes graph for exploring internal links between notes
- Integrated [Mermaid](https://mermaid.js.org/) diagrams and heading-based mind maps (PNG/SVG export)
- Fullscreen presentation mode with laser pointer for demos and meetings
- Callout blocks (`NOTE`, `IMPORTANT`, `WARNING`, `TODO`), image embedding, and HTML, PDF, or static-site export

### HTTP Client

Build and test API workflows alongside your code snippets and project notes without creating an account.

- Send HTTP and GraphQL requests (with schema introspection), stream Server-Sent Events (SSE), and exchange WebSocket messages
- Organize collections and nested folders with inherited auth, headers, variables, checks, and scripts
- Switch environments, protect tokens with OS-keychain secret variables outside the vault, and pass response values via Session variables
- Check responses with assertions and JavaScript tests, then run collections or folders in sequence
- Edit query parameters, headers, authentication, and JSON, text, form, multipart, or binary file payloads
- Generate request code for 20 languages and runtimes (29 generators), including cURL
- Inspect responses and redacted history snapshots, debug traffic in Console, use the built-in Terminal dock, and manage cookies and transport settings
- Import collections from OpenAPI, Postman, and Bruno

See the [HTTP documentation](https://masscode.io/documentation/http/) to get started.

### Math Notebook

A calculator-style notebook for natural-language calculations, conversions, and date math without leaving your workflow.

- Arithmetic, percentages, unit/CSS conversions, and date, timezone, and timecode math
- 155+ fiat currencies and 21 cryptocurrencies with live exchange rates and offline cache
- Variables, `prev`, and aggregates (`sum`, `total`, `average`, `avg`) for iterative calculations
- Finance calculations (compound interest, ROI, loan repayment)

### Drawings

Sketch diagrams, wireframes, and whiteboard ideas on an [Excalidraw](https://excalidraw.com)-powered canvas next to your snippets and notes.

- Searchable list of drawings with keyboard navigation
- Pan and zoom remembered per drawing, with fit-to-content to recenter
- Export drawings as images and embed them directly in your markdown notes

### Developer Tools

Built-in offline utilities (26 tools across 5 categories) for the small tasks that usually send you to a browser tab:

- **Compare:** JSON Diff, Text Diff
- **Converters:** Case Converter, Text ⇄ Unicode, Text ⇄ ASCII Binary, Line Break Normalizer, Base64, JSON ⇄ TOML/XML/YAML, JSON Formatter, Timestamp Converter, Color Converter, Cron Expression Parser
- **Crypto & Security:** Hash Generator, HMAC Generator, Password Generator, UUID Generator, JWT Decoder
- **Web:** URL Parser, URL Encoder/Decoder, Slugify, HTML Entities, RegEx Tester
- **Generators:** JSON Generator, Lorem Ipsum

### Command Palette & Search

Jump to spaces, snippets, notes, HTTP requests, and common actions from anywhere with a keyboard-first command palette.

- Open with <kbd>Cmd+P</kbd> on macOS or <kbd>Ctrl+P</kbd> on Windows and Linux
- Search across snippets, notes, HTTP requests, spaces, and commands
- Optional offline semantic search ("Search by meaning") powered by a built-in local model
- Scope search to a space with `@`, filter by `#tag` or `/folder`, open command mode with `>`, or create items directly from search

### Imports

Bring existing work into your vault with preview-first imports for snippets, notes, and API collections.

- Import snippets from VS Code, Raycast, SnippetsLab, and public GitHub Gists
- Import markdown notes from Obsidian folders
- Import HTTP collections from OpenAPI, Postman, and Bruno
- Review detected items, folders, tags, environments, and warnings before writing anything

### Browser Clipper

Save web content from Chrome, Firefox, or Safari into the local massCode app.

- Install the Chrome version from the [Chrome Web Store](https://chromewebstore.google.com/detail/masscode-clipper/fkaaogdifollkhjbfoabbiocecehaaii) (or load local builds for Firefox and Safari)
- Save selected code as snippets
- Save selected text or readable page content as notes
- Save pages or links as HTTP `GET` requests
- Connect through the local Integration API with an API token

### iOS & iPadOS Companion

Open your Markdown Vault on iPhone and iPad with the native [massCode for iOS & iPadOS](https://apps.apple.com/app/id6850101128) companion app over iCloud Drive or Files (including Git via Working Copy)—no accounts, servers, or subscriptions.

- Offline full-text search and on-device iOS Spotlight Search across `Code` snippets, `Notes`, and tasks, with syntax highlighting and 1-tap fragment copy
- Markdown Tasks with Today, Upcoming, and Completed views, checklists, interactive `Today & Tasks` Home Screen widgets (with Undo), App Icon Badge, and local Daily Task Reminders
- Share Extension (`massCode Capture`), Quick Capture widgets, Siri Shortcuts, Action Button, and Control Center controls to save code, text, and links straight into your Vault Inbox
- Native iPadOS split view layout with hardware keyboard shortcuts
- Free read and search, with an optional one-time Pro unlock (and an interactive Sample Vault to try everything first)

See the [iOS & iPadOS guide](https://masscode.io/documentation/ios.html) for setup and workflows.

### AI Assistant

Ask the built-in assistant to carry out tasks across Code, Notes, and HTTP using your own AI provider account (OpenAI, Anthropic, Google Gemini, DeepSeek, Mistral, xAI, OpenRouter) or a local model (Ollama, LM Studio).

- Edit and format snippets, organize notes, and update tasks
- Find records across your vault and use them in a conversation
- Run HTTP collections with confirmation, explain failed checks, and save reports in Notes
- Request a diff preview before edits, steer or queue tasks while they run, and undo task changes

Cloud providers receive only the context used for the task; use a local model running on your computer for local processing. See the [AI Assistant guide](https://masscode.io/documentation/ai.html) for setup and examples.

## Markdown Vault

Your snippets, notes, and HTTP requests live as plain `.md` files on disk with frontmatter metadata (alongside `.excalidraw` drawings), while HTTP secret values and cookies stay encrypted locally outside the vault.

- **Git-friendly** — track changes and sync via any Git remote
- **Cloud sync** — works with iCloud Drive, Dropbox, Google Drive, OneDrive, and Syncthing (with safe handling for online-only/offloaded files)
- **iPhone & iPad ready** — open the same Vault in the native [iOS & iPadOS companion app](https://masscode.io/documentation/ios.html) via iCloud Drive or Files (including Git / Working Copy)
- **Live sync** — massCode watches the vault and picks up external changes in real time
- **No vendor lock-in** — your data is always yours

## Custom Themes

Customize the app UI and editor syntax highlighting with JSON theme files, or browse and install themes in one click from the built-in [Community Themes Gallery](https://github.com/massCodeIO/masscode-themes). Supports light and dark themes with live reload and automatic OS light/dark theme pairing. See the [theme docs](https://masscode.io/documentation/themes.html).

## Support

massCode is free and open source. But building and maintaining a quality tool takes time. Your support helps keep development going and new features coming.

<div align="center">

[![Open Collective](https://img.shields.io/badge/donate-Open%20Collective-blue.svg?style=popout&logo=opencollective)](https://opencollective.com/masscode)
[![PayPal](https://img.shields.io/badge/donate-PayPal-blue.svg?style=popout&logo=paypal)](https://paypal.me/antongithub)
[![Gumroad](https://img.shields.io/badge/donate-Gumroad-blue?style=popout&logo=data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzQiIGhlaWdodD0iMzMiIHZpZXdCb3g9IjAgMCAzNCAzMyIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPGVsbGlwc2UgY3g9IjE5LjgyODciIGN5PSIxOS4xMzU5IiByeD0iMTQuMTcxNCIgcnk9IjEzLjY3NjUiIGZpbGw9ImJsYWNrIi8+CjxwYXRoIGQ9Ik0xNi4xNzE0IDI5Ljk0NjRDMjQuNDAzMiAyOS45NDY0IDMxLjEyNDEgMjMuNDk5NSAzMS4xMjQxIDE1LjQ4ODdDMzEuMTI0MSA3LjQ3OCAyNC40MDMyIDEuMDMxMDEgMTYuMTcxNCAxLjAzMTAxQzcuOTM5NyAxLjAzMTAxIDEuMjE4NzUgNy40NzggMS4yMTg3NSAxNS40ODg3QzEuMjE4NzUgMjMuNDk5NSA3LjkzOTcgMjkuOTQ2NCAxNi4xNzE0IDI5Ljk0NjRaIiBmaWxsPSIjRkY5MEU4IiBzdHJva2U9ImJsYWNrIiBzdHJva2Utd2lkdGg9IjEuNTYyNSIvPgo8cGF0aCBkPSJNMTUuMDQ2NyAyMi43ODI3QzEwLjg2MiAyMi43ODI3IDguNDAwMzkgMTkuNDAyNCA4LjQwMDM5IDE1LjE5NzZDOC40MDAzOSAxMC44Mjc5IDExLjEwODEgNy4yODI3MSAxNi4yNzc0IDcuMjgyNzFDMjEuNjEwOSA3LjI4MjcxIDIzLjQxNiAxMC45MTA0IDIzLjQ5ODEgMTIuOTcxNUgxOS42NDE2QzE5LjU1OTYgMTEuODE3MyAxOC41NzQ5IDEwLjA4NTkgMTYuMTk1NCAxMC4wODU5QzEzLjY1MTggMTAuMDg1OSAxMi4wMTA3IDEyLjMxMiAxMi4wMTA3IDE1LjAzMjdDMTIuMDEwNyAxNy43NTM1IDEzLjY1MTggMTkuOTc5NSAxNi4xOTU0IDE5Ljk3OTVDMTguNDkyOSAxOS45Nzk1IDE5LjQ3NzUgMTguMTY1NyAxOS44ODc4IDE2LjM1MTlIMTYuMTk1NFYxNC44Njc4SDIzLjk0MzJWMjIuNDUyOUgyMC41NDQyVjE3LjY3MUMyMC4yOTggMTkuNDAyNCAxOS4yMzEzIDIyLjc4MjcgMTUuMDQ2NyAyMi43ODI3WiIgZmlsbD0iYmxhY2siLz4KPC9zdmc+Cg==)](https://antonreshetov.gumroad.com/l/masscode)

</div>

<p align="center">
  <strong>SPONSORS</strong>
</p>

<p align="center">
  <a href="https://torsher.app/?ref=github/massCodeIO">
    <img src='.github/assets/Torsher.svg' alt='Torsher — self-hosted media center for the TV'>
  </a>
  <a href="https://mysigmail.com/?ref=github/massCodeIO">
    <img src='.github/assets/MySigMail.svg'>
  </a>
</p>

## Contributions

massCode accepts external pull requests only for localizations and new syntax highlighting languages. To report a bug, please [open an issue](https://github.com/massCodeIO/massCode/issues/new/choose). For feature requests and ideas, start a discussion in [GitHub Discussions](https://github.com/massCodeIO/massCode/discussions).

See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

## Build Locally

<details>
<summary>Instructions for building from source</summary>

### Prerequisites

- Node.js (>=20.16.0)
- pnpm (>= 10.0.0)

### Install Dependencies

```bash
pnpm install
```

### Build

To build for current platform:

```bash
pnpm build
```

To build for a specific platform:

```bash
pnpm build:mac    # macOS
pnpm build:win    # Windows
pnpm build:linux  # Linux
```

### Development

To run in development mode:

```bash
pnpm dev
```

</details>

## Follow

- News and updates on [X](https://x.com/anton_reshetov)
- [Discussions](https://github.com/massCodeIO/massCode/discussions)
- [Reddit · r/massCode](https://www.reddit.com/r/massCode/)

![](.github/assets/subscribe.gif)

## License

[AGPL-3.0](https://github.com/massCodeIO/massCode/blob/main/LICENSE)

Copyright (c) 2019-present, [Anton Reshetov](https://github.com/antonreshetov).
