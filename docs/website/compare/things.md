---
title: massCode vs Things 3
titleTemplate: false
description: "Compare massCode tasks with Things 3: local Markdown notes versus Apple task planning, reminders, recurring work, and one-time app purchases."
---

[Home](/) / [Compare](/compare/) / massCode vs Things 3

# massCode vs Things 3

[Things 3](https://culturedcode.com/things/) by Cultured Code is a premium, Apple-only task manager with a polished native UI, free Things Cloud sync, and a one-time purchase per platform. massCode is a free, open-source, cross-platform developer workspace where [tasks are notes](/documentation/notes/tasks) — plain Markdown files in a vault on your own disk.

If you live entirely on Apple devices and want a beautifully designed dedicated task manager, Things 3 is the more natural fit. If you work across macOS, Windows, and Linux, or you want your tasks to live as markdown next to your snippets and notes, massCode is the more natural fit.

[Try massCode](/download/) with one engineering note that needs a status and due date.

## At a glance

| | massCode | Things 3 |
| --- | --- | --- |
| License | Open source (AGPL v3, desktop) | Proprietary |
| Pricing | Free on desktop; iOS & iPadOS read/search free, one-time Pro unlock for editing & Tasks | One-time purchase per platform; see current regional App Store prices |
| Data location | Local Markdown Vault on your disk | Local on each device, synced via Things Cloud |
| Sync | iCloud, Dropbox, Google Drive, Syncthing, Git — your choice | Things Cloud, free with the apps |
| Platforms | macOS, Windows, Linux; [iOS & iPadOS companion](/documentation/ios) | macOS, iPadOS, iOS, watchOS, visionOS — Apple only |
| Task model | Notes with `status`, `priority`, and `due` properties | Areas → Projects → To-dos with Headings and Checklists |
| Statuses | Todo, In Progress, Done, Blocked | Open / completed / canceled |
| Priority | None, Low, Medium, High | No numeric priority; uses Today / This Evening / When |
| Due dates | Yes, calendar picker | Yes, plus deadlines |
| Reminders | No | Yes |
| Recurring tasks | No | Yes |
| Subtasks | Markdown checklist inside the note body | Checklist items inside a to-do; structure for grouping via Projects |
| Notes inside a task | Full markdown editor with code, mermaid, mindmap, internal links | Markdown notes field |
| Mobile app | iOS & iPadOS companion (no watchOS or visionOS) | Yes |
| Account required | No | A free Things Cloud account is needed for sync |

Source for Things 3 platform pricing: [Cultured Code’s pricing guide](https://culturedcode.com/things/pricing/) links to each platform’s App Store listing. Prices depend on storefront and may change; check the listings for the devices you use. Things Cloud sync is free with the apps — see [Cultured Code's pricing page](https://culturedcode.com/things/pricing/) and [Things Cloud support](https://culturedcode.com/things/support/articles/2803586/). massCode capabilities updated December 23, 2026.

## Where massCode fits better

massCode is a strong choice when Things' Apple-only lock-in or per-platform purchase is a barrier, or when engineering tasks belong next to your code, notes, and AI workflows.

- **Cross-platform across macOS, Windows, and Linux, plus an optional iOS & iPadOS companion.** All your tasks, snippets, and notes stay in the same [Markdown Vault](/documentation/storage) across desktop operating systems for free. The native [iOS & iPadOS companion](/documentation/ios) adds iPhone and iPad access with free read/search and a single optional one-time Pro purchase (no subscription and no separate purchase per Apple platform like Things).
- **Plain Markdown files on disk.** Every task is a `.md` file with frontmatter—readable in any editor, diffable in Git, and synced via [iCloud, Dropbox, Google Drive, Syncthing, or Git](/documentation/sync) without a proprietary database or sync account.
- **One developer workspace with AI and MCP.** Tasks share the app with [Code](/documentation/code/library), [Notes](/documentation/notes/), [HTTP](/documentation/http/), [Math](/documentation/math/), [Drawings](/documentation/drawings/), [Tools](/documentation/tools/), an optional BYOK/local [AI Assistant](/documentation/ai), and a built-in local [MCP server](/documentation/mcp/) so coding agents can read and update task notes locally.
- **Free and open source.** [AGPL v3](https://github.com/massCodeIO/massCode/blob/main/LICENSE) source on [GitHub](https://github.com/massCodeIO/massCode).

## Where Things 3 fits better

Things 3 is a strong choice when you are all-in on Apple devices and want a dedicated, system-integrated personal task manager.

- **Apple-wide native apps and system integrations.** Things runs on Mac, iPad, iPhone, Apple Watch, and Vision Pro with widgets, Apple Shortcuts, and free Things Cloud sync. massCode has a native [iOS & iPadOS companion](/documentation/ios) (covering Code, Notes, and Tasks in Pro), but does not offer watchOS or visionOS apps, Apple Shortcuts, or push reminders.
- **Structured Areas, recurring tasks, and opinionated planning.** Areas, Projects, Today, This Evening, Upcoming, Anytime, Someday, and recurring tasks go deeper into personal GTD planning than massCode's **Tasks**, **Today**, **Upcoming**, and **Completed** views, single `due` date, and checklist-based subtasks inside the note body.
- **One-time purchase model.** No subscription, though each Apple platform is a separate purchase.

## Who should pick which

- Pick **Things 3** if you are an Apple-only user who wants a beautifully designed, opinionated task manager with reminders, recurring tasks, and free cloud sync.
- Pick **massCode** if you need a cross-platform, free, open-source workspace, and you want your tasks to live as plain markdown next to your snippets, notes, and HTTP requests.

## Related reading

- [From Snippet Manager to a Local-First Developer Workspace](/blog/from-snippet-manager-to-local-first-workspace)
- [massCode vs Apple Reminders](/compare/apple-reminders)
- [Markdown-First Task Manager](/compare/markdown-first-tasks)

## Using both

If you already use Things 3 for personal task management, you can keep it. massCode is not designed to replace a dedicated task manager. Use it where the "task" is really a working note — a piece of code, a research thread, a bug investigation, a meeting follow-up — that you want to track with a status, a priority, and a due date.

[Download massCode](/download/) and try it on a few in-flight work notes.

## Related comparisons

- [Markdown-first tasks for developers](/compare/markdown-first-tasks)
- [massCode vs Obsidian Tasks](/compare/obsidian-tasks)
