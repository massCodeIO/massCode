<script setup lang="ts">
import { withBase } from 'vitepress'
import { event } from 'vue-gtag'
import assets from '../../_data/assets.json'

const appStoreUrl = 'https://apps.apple.com/app/id6850101128'

function trackDownload(platform: string, variant: string, url: string) {
  if (!import.meta.env.VITE_GA)
    return

  event('download_click', {
    platform,
    variant,
    link_url: url,
    transport_type: 'beacon',
  })
}
</script>

<template>
  <h2>macOS</h2>

  <VPButton
    :href="assets.macM1"
    theme="brand"
    text="Download for Apple Silicon"
    @click="trackDownload('macos', 'arm64', assets.macM1)"
  />

  <p>macOS 11.0+</p>

  <VPButton
    :href="assets.mac"
    theme="brand"
    text="Download for Intel"
    @click="trackDownload('macos', 'intel', assets.mac)"
  />

  <p>macOS 10.13+</p>

  <h2>iOS &amp; iPadOS</h2>

  <a
    :href="appStoreUrl"
    target="_blank"
    rel="noopener noreferrer"
    class="app-store-link"
    @click="trackDownload('ios', 'app-store', appStoreUrl)"
  >
    <img
      class="app-store-badge app-store-badge--light"
      :src="withBase('/app-store-badge-black.svg')"
      alt="Download on the App Store"
      width="120"
      height="40"
    >
    <img
      class="app-store-badge app-store-badge--dark"
      :src="withBase('/app-store-badge-white.svg')"
      alt="Download on the App Store"
      width="120"
      height="40"
    >
  </a>

  <p>Companion app for your Markdown Vault via iCloud Drive or Files. Free to read and search; optional one-time Pro unlock with no subscription.</p>
  <p>Not yet available in the EU App Store. <a :href="withBase('/documentation/ios')">Setup guide &amp; iCloud sync</a>.</p>

  <h2>Windows</h2>

  <div style="display: flex; gap: 12px">
    <VPButton
      :href="assets.win"
      theme="brand"
      text="Download for Windows"
      @click="trackDownload('windows', 'installer', assets.win)"
    />

    <VPButton
      :href="assets.winPortable"
      theme="brand"
      text="Download for Windows (portable)"
      @click="trackDownload('windows', 'portable', assets.winPortable)"
    />
  </div>

  <p>Windows 10, 11</p>

  <h2>Linux</h2>

  <VPButton
    :href="assets.linux"
    theme="brand"
    text="Download for Linux"
    @click="trackDownload('linux', 'appimage', assets.linux)"
  />

  <p>Ubuntu</p>
</template>

<style scoped>
.app-store-link {
  display: inline-block;
  margin: 8px 0;
}

.app-store-badge--dark {
  display: none;
}

:global(.dark) .app-store-badge--light {
  display: none;
}

:global(.dark) .app-store-badge--dark {
  display: block;
}
</style>
