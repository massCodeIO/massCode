---
title: Global Picker
description: "Summon a floating snippet picker from any application with a system-wide shortcut to search, switch fragments, and copy or paste snippets without leaving your workflow."
---

# Global Picker

Global Picker opens a compact floating window on top of any application so you can search snippets, switch between tabbed fragments, and copy or paste what you need without switching to the main massCode window.

<img class="screenshot" :src="withBase('/global-picker.png')">

## Enable and Configure

Global Picker is opt-in and disabled by default.

1. Open **Preferences** (<kbd>Cmd+,</kbd> on macOS or <kbd>Ctrl+,</kbd> on Windows and Linux) and go to **Global Picker**.
2. Turn on **Enable Global Picker**.
3. Keep the default shortcut — <kbd>Option+Shift+Space</kbd> on macOS or <kbd>Alt+Shift+Space</kbd> on Windows and Linux — or click the shortcut button to record your own combination. If another app already uses that shortcut, massCode reports a conflict right below the button.
4. Choose **Action on Enter**:
   - **Copy to clipboard** (default) — copies the active fragment and closes the picker.
   - **Paste into active app** — copies the fragment, returns focus to your previous application, and triggers paste. When this mode is selected, you can also toggle **Restore clipboard after paste**.
5. Click **Test Picker** at any time to preview the window immediately.

## Search, Folders, and Fragments

- **Word and semantic search:** start typing to filter snippets by name and text. If semantic search is enabled, results also include records matched by meaning; see [Search by meaning](/documentation/search#search-by-meaning).
- **Folder filter:** narrow the list using the folder selector in the top-right corner. Your selected folder is remembered between openings.
- **Usage-aware ordering:** when the search field is empty, recently and frequently used snippets appear under **Frequently used** above **All snippets**.
- **Fragment memory & preview:** when a snippet has multiple fragments, Global Picker reopens the last fragment you used for that snippet and displays syntax-highlighted preview text with the language and line count in the bottom-right corner.

## Keyboard Shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Select previous / next snippet | <kbd>Up Arrow</kbd> / <kbd>Down Arrow</kbd> | <kbd>Up Arrow</kbd> / <kbd>Down Arrow</kbd> |
| Switch fragment tab | <kbd>Tab</kbd> / <kbd>Shift+Tab</kbd> | <kbd>Tab</kbd> / <kbd>Shift+Tab</kbd> |
| Jump to fragment by number | <kbd>Cmd+1</kbd>–<kbd>9</kbd> | <kbd>Ctrl+1</kbd>–<kbd>9</kbd> |
| Run default action (Copy or Paste) | <kbd>Enter</kbd> | <kbd>Enter</kbd> |
| Run alternative action (Paste or Copy) | <kbd>Cmd+Enter</kbd> | <kbd>Ctrl+Enter</kbd> |
| Open snippet in massCode | <kbd>Cmd+O</kbd> | <kbd>Ctrl+O</kbd> |
| Close picker | <kbd>Esc</kbd> | <kbd>Esc</kbd> |

You can also click any action hint in the footer or double-click a snippet to run it.

## Copy vs Auto-Paste and Platform Notes

**Copy to clipboard** works on every supported OS without extra system permissions.

When **Paste into active app** cannot deliver synthetic paste (for example, missing permissions or a restricted target window), massCode keeps the selected fragment in your clipboard, shows a system notification so you can paste manually with <kbd>Cmd+V</kbd> / <kbd>Ctrl+V</kbd>, and skips clipboard restoration so your fragment is never overwritten.

::: info Platform notes
- **macOS:** Auto-paste requires only **Accessibility** permission (click **Open System Settings** in **Preferences → Global Picker**). Input Monitoring is never required.
- **Windows:** Auto-paste works in standard applications. Windows running with Administrator privileges (elevated apps) block synthetic input and fall back to copying to the clipboard.
- **Linux X11:** Auto-paste requires `xdotool` to be installed on your `PATH`. Without `xdotool`, Global Picker falls back to copying.
- **Linux Wayland:** Auto-paste is not supported on Wayland, so only **Copy to clipboard** is available. Global shortcut registration depends on your desktop environment / XWayland support.
:::

<script setup>
import { withBase } from 'vitepress'
</script>
