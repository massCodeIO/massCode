---
title: Privacy Policy
description: Privacy Policy for massCode for iOS & iPadOS — zero data collection, local-first Markdown Vault, optional iCloud Drive sync, and StoreKit 2 one-time purchase.
navbar: false
sidebar: false
aside: false
editLink: false
---

# Privacy Policy — massCode for iOS & iPadOS

**Effective date:** December 28, 2026

massCode for iOS & iPadOS ("massCode") is a local-first companion app for your massCode Markdown Vault. **We do not collect your personal data.**

## Data Collection

massCode does **not** collect, store, sell, or share any personal information:

- No user accounts or sign-in required.
- No analytics, telemetry, or usage tracking.
- No advertising SDKs or cross-app tracking.
- No third-party crash-reporting SDKs.
- No massCode backend servers receive your snippets, notes, tasks, or metadata.

## Your Vault & iCloud Drive

All snippets, Markdown notes, tasks, folders, and attachments remain strictly on your device or in the storage location you choose (such as your private iCloud Drive folder or a folder selected through the Files app, including providers such as Working Copy).

When you enable **iCloud Drive**, synchronization is handled directly by Apple under [Apple's Privacy Policy](https://www.apple.com/legal/privacy/). We have no access to your iCloud Drive files or Apple Account.

Security-scoped folder bookmarks and local widget preview caches are stored on-device inside the private App Group container (`group.io.masscode.ios`) so the app, Share Extension, and widgets can work together.

## Share Extension & Widgets

Items captured via the Share Extension are saved directly into your Vault. Recent item previews for Home Screen and Lock Screen widgets stay inside the local App Group container on your device. When you check off a task from the interactive Today & Tasks Home Screen widget, the widget updates that task file's completion status directly in your local or iCloud Drive Vault.

## Spotlight Search

When enabled (default on for a connected Vault), massCode indexes your snippets, notes, and tasks locally on your device using Apple's CoreSpotlight so you can find them from iOS Search. Items in Trash and the Sample Vault are excluded. The index is never sent to any massCode or third-party server, and turning off **Settings -> General -> Spotlight Search** or disconnecting your Vault immediately clears it.

## Notifications & Background Refresh

Optional App Icon Badge counts and Daily Task Reminders are scheduled strictly locally on your device using your synced Vault.

Background App Refresh (`UIBackgroundModes: fetch`) runs locally on device only to keep Home/Lock Screen widgets, the optional App Icon Badge, and local Daily Task Reminders up to date. No push notification servers, device tokens, analytics, or tracking are used.

## In-App Purchases

The optional one-time **massCode Pro** unlock is processed exclusively by Apple via StoreKit 2. We never receive or store payment details or billing information.

## Contact

- **Email:** [reshetov.art@gmail.com](mailto:reshetov.art@gmail.com)
- **Support:** [GitHub Discussions](https://github.com/massCodeIO/massCode/discussions)
