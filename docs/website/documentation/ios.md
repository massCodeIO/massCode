---
title: iOS & iPadOS Companion App
description: "Access your massCode Markdown Vault on iPhone and iPad via iCloud Drive or Git — code snippets, Markdown notes, tasks, widgets, and offline search with no subscription."
---

# iOS & iPadOS

The native [massCode for iOS & iPadOS](https://apps.apple.com/app/id6850101128) companion app opens your existing Markdown Vault on iPhone and iPad with no massCode servers, accounts, or subscriptions.

<p>
  <a href="https://apps.apple.com/app/id6850101128" target="_blank" rel="noopener noreferrer" class="ios-doc-badge" data-download-variant="docs-ios-badge">
    <img class="ios-doc-badge__light" :src="withBase('/app-store-badge-black.svg')" alt="Download on the App Store" width="120" height="40" />
    <img class="ios-doc-badge__dark" :src="withBase('/app-store-badge-white.svg')" alt="Download on the App Store" width="120" height="40" />
  </a>
</p>

Not yet available in the EU App Store.

<div class="ios-screenshots">
  <img :src="withBase('/home-ios-snippet.png')" alt="massCode iOS snippet viewer with TypeScript syntax highlighting" />
  <img :src="withBase('/home-ios-tasks.png')" alt="massCode iOS Today tasks view with priorities and checklists" />
</div>

## Workflows

### Capture on the go, triage on desktop

Save code snippets, text, or links from Safari and other apps using the `massCode Capture` Share Extension or Lock Screen **Quick Capture** widget. Everything lands directly in your Markdown Vault Inbox, syncs to your computer, and is immediately readable by your coding agent over [MCP](/documentation/mcp/workflows).

### Tasks & daily focus away from the desk

Markdown task notes you create on desktop sync to iPhone and iPad automatically. Review **Today** and **Upcoming** views, toggle checklists on the move, and stay on track with the **Today & Tasks** widget, opt-in App Icon Badge, and local Daily Task Reminders—without needing a separate task manager or subscription.

### Pocket reference & on-call lookup

Search your snippets, runbooks, and technical notes offline with full-text search across the entire Vault. Open multi-fragment snippets with syntax highlighting and copy any fragment in a single tap when you are away from your laptop.

### iPad reading & editing companion

On iPad, massCode uses a native split-view layout with hardware keyboard shortcuts. Pair it with a keyboard to review long Markdown docs, edit notes, and triage Inbox items in a focused workspace.

For a real-world look at how this fits alongside desktop notes, snippets, and MCP, see [From Snippet Manager to a Local-First Developer Workspace](/blog/from-snippet-manager-to-local-first-workspace).

## Connecting Your Vault

### iCloud Drive (Recommended on macOS)

1. Install and open **massCode** on your iPhone or iPad once with iCloud Drive enabled. This creates the system **massCode** folder with the app icon in iCloud Drive.
2. On your Mac, open **Preferences -> Storage** and click **Move to iCloud for iOS** (or manually select the **massCode** folder that shows the app icon).
3. On macOS 15+, right-click the vault folder in Finder and choose **Keep Downloaded**.

::: info Two "massCode" folders in iCloud Drive?
If you previously created a regular `massCode` folder inside iCloud Drive manually (`iCloud Drive/massCode`), macOS also shows the iOS app container with the same name (`massCode` with the app icon). These are two different folders on disk. Use **Move to iCloud for iOS** in **Preferences -> Storage** to move your vault into the system app container so both devices read the same folder without duplicates. If the old regular folder is empty afterward (without the app icon), you can remove it in Finder.
:::

### Files & Third-Party Providers (Git / Working Copy)

This option also works for **Windows and Linux** users who sync their desktop Markdown Vault with Git rather than iCloud Drive:

1. Sync your desktop Vault folder to a Git repository.
2. Clone that repository on iPhone or iPad using a Files-compatible Git client such as Working Copy.
3. In massCode for iOS & iPadOS, choose **Open Other Folder...** and pick the cloned Vault directory exposed in the Files app.
4. Pull and push changes from your Git client whenever you switch devices.

You can also choose any local device folder or other third-party provider exposed through the Files app.

## Widgets, Badges & Reminders

Add massCode widgets to your Home Screen or Lock Screen to keep tasks and captures one glance away:

| Widget | Locations & sizes | What it shows |
| --- | --- | --- |
| **Today & Tasks** | Home Screen (Small, Medium, Large) · Lock Screen (Circular, Rectangular, Inline) | Overdue and today's tasks from your Markdown Vault |
| **Recent Items** | Home Screen (Medium, Large) | Jump back into recent snippets, notes, or favorites |
| **Quick Capture** | Home Screen (Small, Medium) · Lock Screen (Circular, Rectangular) | Quickly create a snippet, create a note, or search your Vault (creating items requires Pro) |

You can also enable optional local notifications—no cloud push servers involved:

- **App Icon Badge** — opt-in badge count for **Tasks Due**, **Notes Inbox**, or **Snippets Inbox**.
- **Daily Task Reminders** — local reminders scheduled directly on device.

## Share Extension

Use **massCode Capture** from the iOS Share Sheet to save selected code, text, and links from Safari and other apps straight into your `Code` or `Notes` space in the Vault.

Quick Capture via the Share Extension is part of **massCode Pro** (a one-time unlock with no subscription). You can preview the full workflow locally in the interactive Sample Vault before purchasing.

## iPadOS Keyboard Shortcuts

When using iPad with a hardware keyboard:

| Shortcut | Action |
| --- | --- |
| <kbd>Cmd+N</kbd> | Create a new snippet or note in the active space |
| <kbd>Cmd+F</kbd> | Search the Vault |
| <kbd>Cmd+R</kbd> | Refresh the Vault |
| <kbd>Cmd+1</kbd> | Switch to Code |
| <kbd>Cmd+2</kbd> | Switch to Notes |
| <kbd>Cmd+,</kbd> | Open Settings |
| <kbd>Cmd+S</kbd> | Save while editing a snippet or note |

## Free vs. Pro

The desktop massCode app remains free and open source forever. On iOS & iPadOS, reading and search are free, with an optional one-time Pro unlock and no subscription:

- **Free (Read & Search):**
  - Connect your Vault via iCloud Drive or Files
  - Browse folders, tags, Inbox, Favorites, and Trash
  - Offline full-text search across snippets and notes
  - Multi-fragment Code snippets with syntax highlighting and 1-tap Copy
  - Markdown Notes rendering with tables, code blocks, images (Vault attachments & HTTPS), internal links, and checklists
  - Native iPadOS split view layout with keyboard shortcuts
  - Home Screen & Lock Screen widgets for Recent Items, Search, and Today & Tasks
  - Opt-in App Icon Badge (Tasks Due, Notes Inbox, or Snippets Inbox) and local Daily Task Reminders
  - Interactive Sample Vault with local editing, checklists, and folder management unlocked so you can try the full workflow before purchasing
- **massCode Pro (One-Time Purchase):**
  - Create and edit Code snippets, multi-fragment code blocks, Markdown Notes, and interactive checklists
  - Tasks workflow with Tasks, Today, Upcoming, and Completed views, statuses, priorities, due dates, hide completed filter, and completed task cleanup
  - Create, rename, move, and delete folders on device with safe iCloud conflict handling
  - Share Extension (`massCode Capture`) to save code, text, and links from Safari and other apps directly into your Vault
  - Home Screen and Lock Screen Quick Capture widgets

## Compatibility & Scope

- **Supported on iOS & iPadOS:** `Code` and `Notes` (including Tasks).
- **Desktop only:** `HTTP`, `Math Notebook`, `Drawings`, `Tools`, AI Assistant, and MCP.

The iOS app preserves unknown frontmatter fields and leaves unsupported space folders untouched, so opening a shared Vault on iPhone or iPad does not modify desktop-only data.

## Privacy

massCode for iOS & iPadOS requires no account and collects no analytics, telemetry, or tracking data. Your files stay in your own iCloud Drive or Files folder. See the [Privacy Policy](/privacy/) for details.

## Troubleshooting

### Changes aren't appearing right away

iCloud Drive syncs in the background and can occasionally pause or offload files on macOS. Right-click your Vault folder in Finder on macOS 15+ and choose **Keep Downloaded**, check that both devices are pointing to the same `massCode` app container (with the app icon), or press <kbd>Cmd+R</kbd> / pull to refresh inside the iOS app.

### Editing on Mac and iPhone at the same time

massCode uses safe iCloud conflict handling and never overwrites files whose contents have not been downloaded yet. If you edit the same note or snippet on both devices before sync completes, resolve the conflict cleanly without losing either version.

### Missing HTTP, Math, Drawings, or Tools spaces

Only `Code` and `Notes` (including Tasks) are supported on iOS & iPadOS. Your `HTTP`, `Math Notebook`, `Drawings`, and `Tools` folders remain safely untouched in the shared Vault for desktop use.

<script setup lang="ts">
import { withBase } from 'vitepress'
</script>

<style scoped>
.ios-doc-badge {
  display: inline-block;
  margin: 8px 0 4px;
}

.ios-doc-badge__dark {
  display: none;
}

:global(.dark) .ios-doc-badge__light {
  display: none;
}

:global(.dark) .ios-doc-badge__dark {
  display: block;
}

.ios-screenshots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  max-width: 680px;
  margin: 20px 0 8px;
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
