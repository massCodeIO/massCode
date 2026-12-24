---
title: iOS & iPadOS
description: "Connect your massCode Markdown Vault to the native iOS & iPadOS companion app via iCloud Drive or Files."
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

## Connecting Your Vault

### iCloud Drive (Recommended on macOS)

1. Install and open **massCode** on your iPhone or iPad once with iCloud Drive enabled. This creates the system **massCode** folder with the app icon in iCloud Drive.
2. On your Mac, open **Preferences -> Storage** and click **Move to iCloud for iOS** (or manually select the **massCode** folder that shows the app icon).
3. On macOS 15+, right-click the vault folder in Finder and choose **Keep Downloaded**.

::: info Two "massCode" folders in iCloud Drive?
If you previously created a regular `massCode` folder inside iCloud Drive manually (`iCloud Drive/massCode`), macOS also shows the iOS app container with the same name (`massCode` with the app icon). These are two different folders on disk. Use **Move to iCloud for iOS** in **Preferences -> Storage** to move your vault into the system app container so both devices read the same folder without duplicates. If the old regular folder is empty afterward (without the app icon), you can remove it in Finder.
:::

### Files & Third-Party Providers (Git / Working Copy)

In the iOS app, choose **Open Other Folder...** to select any folder exposed through the Files app, including local device folders and third-party providers such as Working Copy (Git).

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
</style>
