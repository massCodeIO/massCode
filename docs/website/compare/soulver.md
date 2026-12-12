---
title: massCode vs Soulver
titleTemplate: false
description: "Compare massCode Math Notebook and Soulver 4: a free cross-platform developer math pad inside a workspace versus a native Apple prose calculator with Shortcuts and CLI."
---

[Home](/) / [Compare](/compare/) / massCode vs Soulver

# massCode vs Soulver

[Soulver](https://soulver.app/) and massCode's [Math Notebook](/documentation/math/) share the same core interaction: type human-readable math lines and see live results alongside each line instead of pecking at a single-line calculator. The difference is what surrounds that scratchpad—a paid, Apple-exclusive native calculator versus a free module inside a cross-platform developer workspace.

- **Soulver** (Soulver 4 released June 2026, alongside Soulver 3) is a proprietary native Swift notepad calculator built exclusively for macOS, iPadOS, and iOS. It specializes in flexible free-prose English parsing, `#tag` stats, sheetbooks/folders/tabs, Finder Quick Look, Spotlight, Apple Shortcuts, an official Alfred workflow, an agent-friendly CLI (`soulver-cli`), and optional Data Services for live stocks, weather, and Wolfram|Alpha / AI (`= ?`).
- **massCode** includes [Math Notebook](/documentation/math/) free inside an open-source ([AGPL v3](https://github.com/massCodeIO/massCode/blob/main/LICENSE)) desktop workspace for macOS, Windows, and Linux. Built on a `mathjs` + NLP pipeline, it sits directly beside [Code snippets](/documentation/code/library), [Markdown notes](/documentation/notes/) and [Tasks](/documentation/notes/tasks), an [HTTP / GraphQL / WebSocket client](/documentation/http/), [Excalidraw Drawings](/documentation/drawings/), and [19 built-in DevTools](/documentation/tools/).

[Try massCode](/download/): run currency, unit, CSS, date, and finance calculations in the same app where you keep snippets, notes, and API requests.

## At a glance

| | massCode (Math Notebook) | Soulver (Soulver 4 / 3) |
| --- | --- | --- |
| Category | Math notebook module inside a developer workspace | Dedicated natural-language notepad calculator |
| License | Open source ([AGPL v3](https://github.com/massCodeIO/massCode/blob/main/LICENSE)) | Proprietary (native Swift); `soulver-cli` is open source |
| Pricing | Free | $59 one-time Universal (Mac, iPad, iPhone); $29 upgrade from v3; $15 iPhone-only; included in Setapp ($15/mo); optional $26/yr Data Services; 60-day trial |
| Platforms | macOS, Windows, Linux | macOS, iPadOS, iOS (Apple platforms only) |
| Natural-language engine | `mathjs` + pattern-based NLP pipeline (`Label: expr`, `"quoted text"`) | Deep free-prose English parsing |
| Currencies & live data | 159 fiat currencies and 21 cryptocurrencies (live rates, offline cache, custom rates); no stocks/weather | 190+ currencies & crypto; optional $26/yr Data Services for stocks, weather, and Wolfram|Alpha / AI (`= ?`) |
| Variables & aggregates | `=` variables, `prev`, `sum`, `total`, `average`/`avg`, `median`, `count` | Multi-word variables, inline answer tokens, subtotals, `#tag` statistics |
| Developer & domain math | CSS (`px`/`pt`/`em` with `ppi`/`em`), 130+ cooking densities, timezones/workdays/Unix/timecode, hex/bin/oct & bitwise, finance | Units, dates/timezones, programmer bases/bitwise, finance, trip planning, live data queries |
| Organization & storage | Flat sheet list stored in `math/.state.yaml` inside the syncable [Markdown Vault](/documentation/storage) | Sheetbooks, nested folders, tabs, iCloud sync |
| System integrations & CLI | Desktop workspace only; no Apple Shortcuts, Quick Look, Spotlight, or Math CLI | Finder Quick Look, Spotlight, Apple Shortcuts, official Alfred workflow, `soulver-cli` |
| AI & MCP | App includes BYOK/local [AI Assistant](/documentation/ai) and `127.0.0.1` [MCP server](/documentation/mcp/) for Code, Notes, and HTTP only (Math is not exposed) | `soulver-cli` for terminal/agent workflows; `= ?` Knowledge Assistant via Data Services |
| Other workspaces | Code snippets, Notes, Tasks, HTTP client, Excalidraw Drawings, 19 DevTools | Calculator-focused |

Sources: [Soulver overview and pricing](https://soulver.app/), [Soulver documentation](https://documentation.soulver.app/), and [Soulver-CLI on GitHub](https://github.com/soulverteam/Soulver-CLI), checked December 11, 2026.

## Where Soulver fits better

Soulver is the stronger choice if you work across Apple devices and want a polished, standalone calculator deeply wired into macOS and iOS.

- **Apple-wide ecosystem and mobile apps.** Soulver runs natively on macOS, iPadOS, and iOS with iCloud sync, so your calculation sheets travel between your Mac and phone.
- **Deep free-prose parsing and `= ?` knowledge queries.** Soulver handles looser natural English inline without needing explicit labels or quotes, and Soulver 4's optional Data Services ($26/yr) add live stock tickers, weather metrics, and Wolfram|Alpha / AI (`= ?`) queries.
- **Structured sheetbooks and `#tag` stats.** Organize large sets of sheets into sheetbooks, nested folders, and tabs, and aggregate across lines with `#tag` statistics.
- **macOS integrations and `soulver-cli`.** Finder Quick Look previews, Spotlight search, Apple Shortcuts, an official Alfred workflow, and the standalone `soulver-cli` let scripts and coding agents evaluate expressions or read and edit Soulver sheets from the terminal.

## Where massCode fits better

massCode is the stronger choice when you want capable developer math on any desktop OS without paying for or maintaining a separate app.

- **Free, open source, and cross-platform.** Math Notebook is included free under [AGPL v3](https://github.com/massCodeIO/massCode/blob/main/LICENSE) on macOS, Windows, and Linux—no license purchase, upgrade fee, or Apple-only lock-in.
- **Calculations right next to code, notes, and APIs.** Keep project sizing, payload math, CSS unit calculations, or timestamp checks one click from [Code snippets](/documentation/code/library), [Notes](/documentation/notes/), [Tasks](/documentation/notes/tasks), [HTTP / GraphQL / WebSocket requests](/documentation/http/), [Drawings](/documentation/drawings/), and [19 built-in DevTools](/documentation/tools/).
- **Rich developer and everyday math syntax.** massCode's `mathjs` + NLP pipeline covers arithmetic, word operators, percentages/change/fractions, scales (`k`, `M`, `B`, `T`), variables & `prev`, `sum`/`total`/`average`/`avg`/`median`/`count` aggregates, CSS units (`px`/`pt`/`em` with configurable `ppi` and `em`), general units and 130+ cooking densities, 159 fiat currencies and 21 cryptocurrencies with live rates, offline caching, and custom exchange rates (`50 EUR in USD at 1.05 USD/EUR`), date/timezone/workdays/Unix/timecode math, hex/bin/oct & bitwise operations, and finance formulas (compound interest, ROI, loan repayments).
- **Synced with your existing vault.** Math sheets live in `math/.state.yaml` inside your [Markdown Vault](/documentation/storage), so iCloud, Dropbox, Google Drive, OneDrive, Syncthing, or Git backs them up alongside the rest of your workspace.

## Honest trade-offs

- **Desktop only.** massCode runs on macOS, Windows, and Linux; there are no iOS or iPadOS apps.
- **No Apple system integrations or menubar widget.** There is no Apple Shortcuts support, Finder Quick Look preview, Spotlight indexing, official Alfred workflow, or menubar quick-calculator widget.
- **No Math CLI (`soulver-cli`).** You cannot pipe terminal expressions into Math Notebook or read and edit sheets from shell scripts.
- **Not exposed via AI Assistant or MCP.** massCode's [AI Assistant](/documentation/ai) and local `127.0.0.1` [MCP server](/documentation/mcp/) operate across **Code**, **Notes**, and **HTTP** only—they do not read, evaluate, or modify Math Notebook sheets.
- **Stricter pattern-based parsing.** massCode expects supported phrase patterns, `Label: expression` prefixes, or double-quoted inline text (`"Model 227"`) rather than arbitrary free-form prose anywhere on a line.
- **No live stocks, weather, or Wolfram queries.** Live lookups cover fiat and crypto exchange rates only.
- **Flat sheet list stored in `.state.yaml`.** Math Notebook uses a flat list of sheets (no nested folders or sheetbooks inside Math), and sheets are stored together in `math/.state.yaml` inside your vault rather than as individual `.md` files per sheet.

## Moving from Soulver to massCode

massCode does not include a direct importer for Soulver files or `.slvr` sheetbooks.

1. Open the sheet you want to reuse in Soulver and copy its plain text lines.
2. Paste them into a new sheet in massCode's [Math Notebook](/documentation/math/).
3. Adapt Soulver-specific syntax where needed: wrap descriptive text in quotes (`"..."`) or move descriptions before a colon (`Price: ...`), replace clicked answer tokens with `=` variables or `prev`, replace `#tag` totals with blank-line-delimited `sum` / `average` / `median` / `count` blocks, and remove live stock, weather, or `= ?` queries.

Keep your existing Soulver sheetbooks untouched if you still depend on iPhone/iPad access, Apple Shortcuts, or `soulver-cli`.

## Who should pick which

- Pick **Soulver** if you are on Apple devices and want native macOS/iPadOS/iOS apps, iCloud sync, free-prose parsing, `#tag` stats, sheetbooks, Shortcuts/Spotlight/Quick Look/Alfred integrations, `soulver-cli`, or live stocks, weather, and Wolfram|Alpha queries.
- Pick **massCode** if you work on macOS, Windows, or Linux (or across platforms) and want a free, open-source developer scratchpad for currencies, CSS/unit conversions, dates, bases, and finance right inside the same workspace as your snippets, notes, and HTTP requests.
- **Use both** if Soulver is your personal macOS/iOS calculator and shortcut/CLI tool, while massCode's Math Notebook handles quick project math right next to your code snippets and API collections.

## Frequently asked questions

### Is massCode a free cross-platform alternative to Soulver?

For everyday developer, currency, unit, date, and finance calculations on desktop, yes—Math Notebook is included free under [AGPL v3](https://github.com/massCodeIO/massCode/blob/main/LICENSE) on macOS, Windows, and Linux. It trades Soulver's Apple-native integrations, mobile apps, free-prose tolerance, sheetbooks, and live stocks/weather for cross-platform availability inside a developer workspace.

### Can massCode convert currencies and units offline like Soulver?

Yes. Math Notebook supports 159 fiat currencies and 21 cryptocurrencies, refreshes live rates when online, falls back to its local offline cache when offline, and accepts custom inline exchange rates (`50 EUR in USD at 1.05 USD/EUR`). Unit, CSS (`px`/`pt`/`em`), base, date, and finance math all evaluate locally offline.

### Can I access Math Notebook from massCode's MCP server, AI Assistant, or CLI?

No. massCode's local [MCP server](/documentation/mcp/) and BYOK/local [AI Assistant](/documentation/ai) work only with **Code**, **Notes**, and **HTTP**. Math Notebook also has no standalone CLI like `soulver-cli`.

### Can I import Soulver files directly into massCode?

No. There is no Soulver importer. Copy and paste plain text lines into a new Math Notebook sheet and adjust any Soulver-only tokens, `#tag` stats, or prose labels.

### How does massCode store Math Notebook sheets?

Math Notebook stores its flat list of sheets inside `math/.state.yaml` in your [Markdown Vault](/documentation/storage), rather than as separate `.md` files per sheet. Because `math/.state.yaml` lives in the vault folder, it syncs along with your snippets, notes, and HTTP collections through iCloud, Dropbox, Google Drive, OneDrive, Syncthing, or Git.

## Try massCode

[Download massCode](/download/) to try Math Notebook alongside code snippets, Markdown notes, HTTP requests, Excalidraw drawings, and 19 built-in developer tools.

## Related comparisons

- [massCode vs Obsidian](/compare/obsidian)
- [massCode vs SnippetsLab](/compare/snippetslab)
- [massCode vs Raycast Snippets](/compare/raycast)
- [All comparisons](/compare/)
