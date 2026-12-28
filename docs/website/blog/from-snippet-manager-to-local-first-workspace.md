---
title: "From Snippet Manager to a Local-First Workspace"
description: "How I moved off Notion, Obsidian, Postman, and Things 3 into one local Markdown Vault on desktop and iOS, and why a knowledge base matters in the AI era."
date: "2026-12-28"
---

<script setup>
import { withBase } from 'vitepress'
</script>

# From Snippet Manager to a Local-First Developer Workspace

<p class="blog-meta">December 28, 2026 · Anton Reshetov</p>

If you ran into **massCode** years ago, you probably remember it as an open-source code snippet manager. That is what I set out to build in 2019. Before massCode existed, I used **Quiver** (whose author gifted me a license key) and later **SnippetsLab**. Both apps shaped how I wanted a snippet tool to feel, and massCode started as my cross-platform, open-source take on them.

Six years later, the app covers a lot more ground. It runs on **macOS, Windows, Linux, iOS, and iPadOS**, and combines code snippets, linked Markdown notes, tasks, an HTTP/GraphQL/WebSocket client, Excalidraw drawings, a math notebook, offline dev tools, and a local MCP server for coding agents. All on top of one Markdown Vault on disk.

I never planned to build an all-in-one workspace. It happened slowly, one annoying failure in my own setup at a time.

## How I ended up replacing five apps

My old stack grew without much planning. Notes and project specs lived in **Notion**. Then Notion cut off access in my region, and I lost the habit of trusting proprietary cloud apps overnight. I moved everything to local Markdown files in **Obsidian**. Owning plain files immediately felt better, and Obsidian is genuinely fast. The only annoyance was that my notes sat in a completely separate world from my snippets and API work. Connecting a spec to a real request or a helper function meant juggling links and copy-pasting between apps.

For APIs, I used **Paw** for a while (I got a license key from a Twitter giveaway, probably for a repost) and later **Postman**. Postman slowly turned into a heavy, account-first platform crowded with team features and upsells when all I wanted was to send a local request and read the response.

On mobile, I relied on **Things 3**. It is still a great task manager, and I have no complaints about how it feels to use. The problem was isolation. Tasks I captured on my phone stayed trapped inside Things, cut off from my notes, code snippets, and the coding agents running on my laptop.

massCode did not start on Markdown files either. Early versions stored everything in a single JSON file, and v4 moved to SQLite. When I decided to bring notes into the same app instead of running Obsidian and massCode side by side, a binary database felt like the wrong foundation. In v5 (March 2026), I migrated storage to a plain Markdown Vault and shipped Notes on top of it. Once everything lived as readable `.md` files on disk, adding an HTTP client, a local MCP server, and eventually an iOS companion made far more sense than keeping five separate apps glued together.

## "Aren't code snippets dead in the AI era?"

Boilerplate snippets definitely are. Keeping a folder for "debounce in JavaScript" or "sort an array of objects" makes no sense anymore when an LLM writes that instantly.

A personal engineering knowledge base is a different story. Architecture notes verified in production, subtle library bugs, real API contracts you already debugged, diagrams, and the patterns you actually want reused in your codebase are still worth keeping. In fact, they pull double duty now.

First, they become context for your daily tools. massCode includes a built-in local MCP server that works with **Antigravity**, **Claude Code / Claude Desktop**, **Codex**, **Cursor**, **VS Code Copilot**, or any other MCP-compatible client. Rather than pasting the same background into every new chat or letting an agent guess payload shapes, it can search your Vault, follow `[[wiki-links]]`, read your proven multi-fragment helpers, and run saved HTTP requests. Environment secrets and cookies stay in your OS keychain, so they do not end up inside the prompt.

Second, writing things down keeps your own head sharp. The easiest habit to slip into with AI coding is *prompt → copy → paste → forget*. You move fast today and slowly stop understanding how your own projects fit together. Putting what you learned into a note, linking it to the related snippet or endpoint, and reviewing your Inbox forces you to actually digest the solution.

## Why one local Vault holds together

Most workspaces feel slow and tangled because they dump every feature into one opaque database. Under the hood, massCode keeps things simple: snippets, notes, tasks, and API collections live as plain Markdown files on disk. You can sync them with Git, iCloud Drive, or Syncthing, back them up however you want, or open them in any text editor. There is no massCode cloud, no account, and no telemetry.

Secrets and cookies are kept out of the Vault in your local OS keychain, so syncing your files does not mean syncing credentials. On top of that sits one retrieval layer: full-text search, the [Command Palette](/documentation/command-palette), the [Global Picker](/documentation/global-picker), and the [local MCP server](/documentation/mcp/). A single project note can link straight to the exact code fragment and HTTP request behind it, and both you and your coding agent navigate the same graph.

<div class="blog-screenshots">
  <img :src="withBase('/home-notes-graph.png')" alt="massCode Notes view showing linked Markdown notes and knowledge graph" />
  <img :src="withBase('/home-http.png')" alt="massCode HTTP client workspace with collections, request builder, and response viewer" />
</div>

## Bringing the Vault to iOS & iPadOS

The desktop app covered most of my workday, but a Vault you can only open at your desk still leaves gaps. When you read a good post away from your laptop or think of a fix while walking, you still need somewhere to drop it.

The native [massCode for iOS & iPadOS](/documentation/ios) companion app opens that same Markdown Vault directly, without any massCode servers or subscriptions. From Safari or other apps, you can save code, text, or links straight into your Vault Inbox through the iOS Share Sheet or a Lock Screen widget. Once synced to desktop, your coding agent can triage those captures right alongside everything else via MCP.

Tasks work the same way. Markdown task notes created on desktop show up in **Today** and **Upcoming** views with checklists, priorities, widgets, and local reminders. That was the point where I finally stopped opening Things 3 for day-to-day capture and focus.

For reading and learning away from the desk, the app keeps the whole Vault searchable offline, including multi-fragment snippets with 1-tap copy. On iPad, the split-view layout and hardware keyboard shortcuts make it comfortable to read long notes and clear out the Inbox.

Sync stays under your control. On macOS, **iCloud Drive** handles it out of the box. On Windows and Linux, you can keep the Vault in **Git** and open it on iOS through a client like Working Copy.

<div class="ios-screenshots">
  <img :src="withBase('/home-ios-snippet.png')" alt="massCode iOS snippet viewer with TypeScript syntax highlighting" />
  <img :src="withBase('/home-ios-tasks.png')" alt="massCode iOS Today tasks view with priorities and checklists" />
</div>

## What I'll cover next

This post is the big picture. Upcoming posts will dig into specific workflows with concrete, reproducible examples:

1. **Local memory for coding agents via MCP:** reusing proven snippets, debugging APIs without leaking secrets, and triaging your Inbox. Current docs: [MCP Workflows](/documentation/mcp/workflows).
2. **Desktop + iOS local-first workflow:** capturing on iPhone, triaging on desktop, running tasks, and syncing via iCloud (Mac) or Git (Windows/Linux). Current docs: [iOS & iPadOS](/documentation/ios) and [massCode vs Things 3](/compare/things).
3. **A local-first API workflow without Postman bloat:** HTTP, GraphQL, WebSocket, JS tests, and endpoint docs in plain files. Current docs: [HTTP Client](/documentation/http/) and [massCode vs Postman](/compare/postman).
4. **Shipping a feature from one local window:** specs, Excalidraw drawings, math scratchpads, offline dev tools, and snippets side by side. Current docs: [massCode vs Obsidian](/compare/obsidian).

## Where massCode is not the right fit

A few real limitations worth knowing up front:

- **No cloud multiplayer or team RBAC.** There are no massCode servers, real-time cursors, or shared cloud workspaces. If your team needs browser-based multiplayer docs or centralized Postman workspaces, pick a tool built for that.
- **Focused mobile scope.** The iOS & iPadOS app handles Code, Notes, and Tasks. It does not include the HTTP client, Excalidraw canvas, math notebook, or dev tools.
- **Licensing and pricing.** Desktop is open source under **AGPL-3.0**. On iOS & iPadOS, reading, search, and widgets are free (with a built-in Sample Vault to try editing first), while editing, tasks, and quick capture are unlocked with a **one-time Pro purchase** and no subscription.
- **App Store region.** massCode for iOS & iPadOS is **not yet available in the EU App Store**.
- **Standalone to-do polish.** Things 3 has years of refinement purely as a task manager. If you want tasks completely separate from your code and notes, Things 3 is still hard to beat.

If you want to look at the setup or try it locally:

- [Download massCode for macOS, Windows, and Linux](/download/)
- [Set up massCode for iOS & iPadOS](/documentation/ios)
- [Explore MCP Workflows](/documentation/mcp/workflows)

<style scoped>
.blog-meta {
  margin: -8px 0 24px;
  font-size: 0.9rem;
  color: var(--vp-c-text-2);
}

.blog-screenshots {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
  margin: 24px 0;
}

.blog-screenshots img {
  width: 100%;
  height: auto;
  display: block;
  border-radius: 12px;
  border: 1px solid var(--vp-c-divider);
}

.ios-screenshots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  max-width: 680px;
  margin: 24px 0;
}

.ios-screenshots img {
  width: 100%;
  height: auto;
  display: block;
  border-radius: 12px;
  border: 1px solid var(--vp-c-divider);
}

@media (max-width: 600px) {
  .ios-screenshots {
    grid-template-columns: 1fr;
    max-width: 340px;
  }
}
</style>
