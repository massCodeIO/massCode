---
title: Sponsor massCode
description: "Sponsor massCode and be recognized across the project website, GitHub repository, release notes, and community updates."
---

<script setup>
import githubStats from '../.vitepress/_data/github-stats.json'

function formatMetric(value) {
  const number = Number(value)

  if (!Number.isFinite(number) || number <= 0)
    return '—'

  if (number < 1000)
    return `${Math.floor(number).toLocaleString('en-US')}+`

  const precision = number >= 100000 ? 1000 : 100
  const rounded = Math.floor(number / precision) * precision
  const shortValue = rounded / 1000
  const formatted = Number.isInteger(shortValue) ? shortValue.toString() : shortValue.toFixed(1)

  return `${formatted}k`
}

const githubStars = formatMetric(githubStats.stars)
const githubForks = formatMetric(githubStats.forks)
const releaseDownloads = formatMetric(githubStats.releaseDownloads)
const releasesCount = formatMetric(githubStats.releasesCount)
const activeDevelopmentYears = `${githubStats.activeDevelopmentYears}+`
</script>

# Sponsor massCode

**Support massCode and be recognized across the project website, GitHub repository, release notes, and community updates.**

massCode is a free, cross-platform developer workspace for code snippets, markdown notes, HTTP requests, calculations, drawings, and built-in developer tools. It runs natively on macOS, Windows, and Linux, and is built for developers who want practical tools without accounts, cloud lock-in, or surveillance.

<div class="sponsor-actions">
  <VPButton
    href="https://opencollective.com/masscode"
    theme="brand"
    text="Become a Sponsor"
  />
  <VPButton
    href="mailto:reshetov.art@gmail.com"
    theme="alt"
    text="Contact via Email"
  />
</div>

## What massCode is

massCode helps developers organize, find, and reuse technical knowledge across one desktop app: Code Snippets, Markdown Notes, an HTTP Client, a Math Notebook, Drawings (powered by Excalidraw), 26 built-in DevTools, an optional BYOK AI Assistant, and a built-in local MCP server.

Unlike cloud-based alternatives, massCode stores user content locally as plain Markdown files. Developers keep ownership of their data, can sync it with the tools they already trust, and avoid being tied to a proprietary backend.

## Why it matters

- **Local-first by design.** No accounts, no telemetry, no cloud dependency. User data stays on the user's machine.
- **Privacy-respecting.** massCode aligns with developers who want useful software without behavioral tracking.
- **Open source and AGPL-3.0 licensed.** The app is auditable, forkable, and maintained in public.
- **A daily-use developer tool.** massCode is not an invisible dependency. It is a desktop app developers open directly during work.

## By the numbers

| Metric | Value |
| --- | --- |
| GitHub stars | <strong>{{ githubStars }}</strong> |
| GitHub forks | <strong>{{ githubForks }}</strong> |
| GitHub release downloads | <strong>{{ releaseDownloads }}</strong> |
| Published releases | <strong>{{ releasesCount }}</strong> |
| Years in active development | <strong>{{ activeDevelopmentYears }}</strong>, since 2019 |
| Platforms | macOS (Apple Silicon & Intel), Windows, Linux |
| Core spaces | Code, Notes, HTTP, Drawings, Math — stored in a local Markdown Vault |
| Built-in capabilities | 26 offline DevTools, BYOK AI assistant, local MCP server |
| Companion ecosystem | VS Code extension, Raycast extension, Chrome Web Clipper, community Themes registry |
| Telemetry / tracking | **None, by design** |

::: info A note on user analytics
massCode collects no telemetry and tracks no users. That is a core product principle, not an oversight. The project measures reach through GitHub stars, release downloads, and community engagement instead of surveillance.
:::

## Recent milestones

- **massCode v6 (current: v6.4)** expanded the workspace with Drawings (Excalidraw), a BYOK AI Assistant, a built-in local MCP server (`127.0.0.1`) for Antigravity, Claude Code, Codex, Cursor, VS Code Copilot, and any other MCP-compatible client, a full HTTP Client (cURL import, SSE, GraphQL schema introspection, OAuth 2.0, AWS Signature v4, WebSocket, Folder Runner, and JS scripts), 26 built-in DevTools, and the community Themes registry (`masscode-themes`).
- **massCode v5** introduced the plain-file Markdown Vault storage architecture and the multi-space workspace model.
- Independent solo maintenance with a consistent public release cadence since 2019 across GitHub Discussions, issues, and pull requests.

## Why sponsor massCode

- **Support a developer tool with real daily utility.** massCode is a desktop app developers open directly while working with snippets, notes, requests, and calculations.
- **Get visible, non-intrusive recognition.** Sponsorship includes clear placement on the website, GitHub repository, release notes, and community updates, depending on the partnership.
- **Back local-first and open-source values.** Sponsorship publicly supports privacy-respecting software, user-owned data, and independent developer tooling.
- **Choose a flexible format.** Sponsorship can be monthly, annual, one-time, in-kind, or arranged around a specific release or initiative.

## Sponsorship options & placements

| Format | Recognition & Placement |
| --- | --- |
| **Website sponsor** | Logo and link placement on the `masscode.io` homepage and documentation sidebar (`rel="noopener sponsored"`). |
| **Repository sponsor** | Logo and link visibility in the GitHub `README.md` and related project pages. |
| **Release sponsor** | Mention in GitHub Releases notes and social announcements for major or minor releases. |
| **Open Collective sponsor** | Public backing via [Open Collective](https://opencollective.com/masscode) for ongoing development. |
| **Infrastructure / in-kind partner** | Product credits for builds, code signing, testing, distribution, or other project needs. |

## Available sponsor slots

Featured sponsor placements on the `masscode.io` homepage, documentation sidebar, GitHub `README.md`, and upcoming v6.x release notes are currently open. Reach out if your team would like to reserve a slot or discuss a custom sponsorship package.

## Logistics & FAQ

- **Invoices & billing:** Company sponsorships can be handled directly through Open Collective (which provides receipts and tax documentation for organizations) or via a direct invoice on request.
- **Licensing:** massCode is licensed under AGPL-3.0. Sponsorship funds ongoing public development and does not require proprietary licensing changes.
- **Independence & editorial policy:** massCode remains ad-free inside the desktop application and strictly zero-telemetry. Sponsor recognition is limited to explicit, non-intrusive placements on the website, repository, and release announcements.

::: tip Looking to make a personal donation?
If you want to support massCode individually with a one-time contribution (Gumroad, PayPal, or crypto) and receive a Supporter license key for the app, visit the [Support massCode](/donate/) page.
:::

## Get in touch

If your company wants to support independent open-source software and reach developers who care about privacy, ownership, and local-first tools, get in touch.

<div class="sponsor-actions">
  <VPButton
    href="https://opencollective.com/masscode"
    theme="brand"
    text="Sponsor on Open Collective"
  />
  <VPButton
    href="mailto:reshetov.art@gmail.com"
    theme="alt"
    text="Email Anton"
  />
</div>

Contact: [reshetov.art@gmail.com](mailto:reshetov.art@gmail.com)

Project: [github.com/massCodeIO/massCode](https://github.com/massCodeIO/massCode)
