<script setup lang="ts">
import { ArrowRight } from 'lucide-vue-next'
import { withBase } from 'vitepress'
import { trackDownload } from '../../composables/analytics'
import HomeCard from './HomeCard.vue'

const appStoreUrl = 'https://apps.apple.com/app/id6850101128'
</script>

<template>
  <HomeCard
    id="ios"
    as="section"
    glow="right"
    fade-bottom
    class="companion"
    aria-labelledby="ios-title"
  >
    <div class="companion-copy">
      <span class="section-label">IOS &amp; IPADOS COMPANION</span>
      <h3 id="ios-title">
        Your vault, in your pocket.
      </h3>
      <p>
        Browse code snippets, Markdown notes, and tasks on iPhone and iPad over
        iCloud Drive or Files—no account or subscription. Reading, Spotlight
        search, and Home &amp; Lock Screen widgets are free; unlock full
        editing, interactive Tasks widgets, Siri Shortcuts, Control Center, and
        quick capture with a one-time Pro purchase.
      </p>
      <div class="companion-actions">
        <a
          class="app-store-link"
          :href="appStoreUrl"
          target="_blank"
          rel="noopener noreferrer"
          data-download-tracked
          @click="trackDownload('ios', 'home-companion', appStoreUrl)"
        >
          <img
            class="app-store-badge"
            :src="withBase('/app-store-badge-black.svg')"
            alt="Download on the App Store"
            width="120"
            height="40"
          >
        </a>
        <a
          class="docs-link"
          :href="withBase('/documentation/ios')"
        >
          Explore iOS &amp; iPadOS <ArrowRight
            :size="16"
            aria-hidden="true"
          />
        </a>
      </div>
      <p class="companion-note">
        Not yet available in the EU App Store.
      </p>
    </div>
    <div class="companion-visual">
      <div class="phone-frame phone-front">
        <img
          :src="withBase('/home-ios-snippet.png')"
          alt="massCode iOS snippet viewer with TypeScript syntax highlighting"
          width="640"
          height="1390"
          loading="lazy"
        >
      </div>
      <div class="phone-frame phone-back">
        <img
          :src="withBase('/home-ios-tasks.png')"
          alt="massCode iOS Today tasks view with priorities and checklists"
          width="640"
          height="1390"
          loading="lazy"
        >
      </div>
    </div>
  </HomeCard>
</template>

<style scoped>
.companion {
  --card-fade-height: 56px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  align-items: center;
  gap: 24px;
  margin-top: 24px;
  scroll-margin-top: 88px;
}
.companion-copy {
  position: relative;
  z-index: 2;
  padding: 48px 0 48px 48px;
}
.section-label {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--home-muted);
}
h3 {
  margin-top: 14px;
  font-size: clamp(32px, 3.6vw, 44px);
  line-height: 1.12;
  letter-spacing: -0.035em;
  text-wrap: balance;
}
.companion-copy > p:not(.companion-note) {
  margin-top: 18px;
  color: var(--home-muted);
  font-size: 15px;
  line-height: 1.7;
}
.companion-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px 24px;
  margin-top: 24px;
}
.app-store-link {
  display: inline-flex;
  align-items: center;
}
.companion .app-store-badge {
  display: block;
  width: 120px;
  height: 40px;
  filter: none;
}
.docs-link {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  font-size: 13px;
  color: var(--home-highlight);
}
.docs-link:hover {
  text-decoration: underline;
  text-underline-offset: 4px;
}
.companion-note {
  margin-top: 14px;
  font-size: 12px;
  color: var(--home-muted);
}
.companion-visual {
  position: relative;
  z-index: 0;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  align-self: stretch;
  min-height: 420px;
  height: 100%;
  padding: 36px 28px 0;
  overflow: hidden;
}
.phone-frame {
  flex-shrink: 0;
  padding: 6px;
  border: 1px solid rgb(255 255 255 / 14%);
  border-radius: 30px;
  background: #000;
  overflow: hidden;
  box-shadow: 0 24px 48px -12px rgb(0 0 0 / 55%);
}
.companion .phone-frame img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 24px;
  filter: none;
}
.phone-front {
  position: relative;
  z-index: 2;
  width: clamp(204px, 20vw, 248px);
  margin-right: -18px;
  margin-bottom: -140px;
}
.phone-back {
  position: relative;
  z-index: 1;
  width: clamp(188px, 18.5vw, 228px);
  margin-bottom: -165px;
  opacity: 0.92;
}
a:focus-visible {
  outline: 2px solid var(--home-highlight);
  outline-offset: 4px;
  border-radius: 4px;
}
@media (max-width: 900px) {
  .companion {
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .companion-copy {
    padding: 36px 28px 0;
  }
  .companion-visual {
    min-height: 0;
    height: 360px;
    padding: 20px 24px 0;
  }
  .phone-front {
    width: min(54%, 224px);
    margin-right: -16px;
    margin-bottom: -118px;
  }
  .phone-back {
    width: min(49%, 204px);
    margin-bottom: -140px;
  }
}
@media (max-width: 640px) {
  .companion-copy {
    padding: 28px 24px 0;
  }
  .companion-visual {
    height: 300px;
    padding: 16px 16px 0;
  }
  .phone-frame {
    padding: 5px;
    border-radius: 24px;
  }
  .companion .phone-frame img {
    border-radius: 19px;
  }
  .phone-front {
    width: min(54%, 202px);
    margin-right: -14px;
    margin-bottom: -94px;
  }
  .phone-back {
    width: min(49%, 182px);
    margin-bottom: -114px;
  }
}
</style>
