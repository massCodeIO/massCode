<script setup lang="ts">
import { i18n } from '@/electron'

interface Props {
  size?: number
}

const props = withDefaults(defineProps<Props>(), {
  size: 120,
})

// Static ISO/IEC 18004 QR code (Version 3, ECC M, 29x29) for
// https://apps.apple.com/app/id6850101128 — verified with Apple Vision.
const QR_PATH
  = 'M0,0h7v1h-7zM8,0h3v1h-3zM15,0h5v1h-5zM22,0h7v1h-7zM0,1h1v1h-1zM6,1h1v1h-1zM8,1h1v1h-1zM11,1h1v1h-1zM14,1h2v1h-2zM18,1h1v1h-1zM22,1h1v1h-1zM28,1h1v1h-1zM0,2h1v1h-1zM2,2h3v1h-3zM6,2h1v1h-1zM10,2h2v1h-2zM13,2h3v1h-3zM18,2h3v1h-3zM22,2h1v1h-1zM24,2h3v1h-3zM28,2h1v1h-1zM0,3h1v1h-1zM2,3h3v1h-3zM6,3h1v1h-1zM8,3h1v1h-1zM11,3h1v1h-1zM17,3h1v1h-1zM19,3h1v1h-1zM22,3h1v1h-1zM24,3h3v1h-3zM28,3h1v1h-1zM0,4h1v1h-1zM2,4h3v1h-3zM6,4h1v1h-1zM9,4h2v1h-2zM13,4h1v1h-1zM17,4h1v1h-1zM19,4h1v1h-1zM22,4h1v1h-1zM24,4h3v1h-3zM28,4h1v1h-1zM0,5h1v1h-1zM6,5h1v1h-1zM14,5h1v1h-1zM16,5h1v1h-1zM19,5h2v1h-2zM22,5h1v1h-1zM28,5h1v1h-1zM0,6h7v1h-7zM8,6h1v1h-1zM10,6h1v1h-1zM12,6h1v1h-1zM14,6h1v1h-1zM16,6h1v1h-1zM18,6h1v1h-1zM20,6h1v1h-1zM22,6h7v1h-7zM8,7h1v1h-1zM10,7h1v1h-1zM13,7h2v1h-2zM17,7h3v1h-3zM0,8h1v1h-1zM2,8h2v1h-2zM5,8h3v1h-3zM9,8h3v1h-3zM13,8h6v1h-6zM22,8h1v1h-1zM25,8h1v1h-1zM27,8h2v1h-2zM0,9h2v1h-2zM3,9h3v1h-3zM8,9h3v1h-3zM15,9h1v1h-1zM19,9h4v1h-4zM24,9h1v1h-1zM28,9h1v1h-1zM1,10h3v1h-3zM6,10h5v1h-5zM12,10h1v1h-1zM14,10h1v1h-1zM16,10h2v1h-2zM21,10h2v1h-2zM24,10h1v1h-1zM26,10h2v1h-2zM0,11h2v1h-2zM5,11h1v1h-1zM7,11h1v1h-1zM13,11h3v1h-3zM28,11h1v1h-1zM1,12h2v1h-2zM6,12h2v1h-2zM10,12h1v1h-1zM15,12h1v1h-1zM17,12h1v1h-1zM23,12h1v1h-1zM25,12h2v1h-2zM0,13h3v1h-3zM5,13h1v1h-1zM8,13h4v1h-4zM13,13h1v1h-1zM17,13h3v1h-3zM22,13h1v1h-1zM26,13h3v1h-3zM1,14h1v1h-1zM3,14h4v1h-4zM10,14h1v1h-1zM14,14h3v1h-3zM19,14h1v1h-1zM22,14h1v1h-1zM26,14h3v1h-3zM2,15h4v1h-4zM8,15h1v1h-1zM10,15h2v1h-2zM13,15h1v1h-1zM18,15h3v1h-3zM24,15h1v1h-1zM27,15h1v1h-1zM3,16h1v1h-1zM6,16h1v1h-1zM8,16h1v1h-1zM19,16h3v1h-3zM24,16h2v1h-2zM27,16h1v1h-1zM1,17h5v1h-5zM12,17h2v1h-2zM16,17h2v1h-2zM21,17h1v1h-1zM23,17h1v1h-1zM25,17h3v1h-3zM0,18h1v1h-1zM5,18h3v1h-3zM11,18h2v1h-2zM15,18h3v1h-3zM20,18h2v1h-2zM24,18h1v1h-1zM26,18h1v1h-1zM2,19h1v1h-1zM4,19h1v1h-1zM7,19h1v1h-1zM10,19h1v1h-1zM16,19h3v1h-3zM23,19h1v1h-1zM26,19h1v1h-1zM1,20h1v1h-1zM3,20h1v1h-1zM5,20h2v1h-2zM10,20h4v1h-4zM15,20h12v1h-12zM8,21h2v1h-2zM11,21h1v1h-1zM13,21h2v1h-2zM17,21h2v1h-2zM20,21h1v1h-1zM24,21h5v1h-5zM0,22h7v1h-7zM8,22h1v1h-1zM12,22h2v1h-2zM15,22h1v1h-1zM17,22h1v1h-1zM19,22h2v1h-2zM22,22h1v1h-1zM24,22h2v1h-2zM27,22h1v1h-1zM0,23h1v1h-1zM6,23h1v1h-1zM8,23h1v1h-1zM10,23h1v1h-1zM15,23h2v1h-2zM18,23h1v1h-1zM20,23h1v1h-1zM24,23h2v1h-2zM27,23h2v1h-2zM0,24h1v1h-1zM2,24h3v1h-3zM6,24h1v1h-1zM9,24h1v1h-1zM11,24h1v1h-1zM14,24h1v1h-1zM17,24h1v1h-1zM20,24h5v1h-5zM26,24h1v1h-1zM28,24h1v1h-1zM0,25h1v1h-1zM2,25h3v1h-3zM6,25h1v1h-1zM8,25h2v1h-2zM12,25h4v1h-4zM17,25h1v1h-1zM20,25h2v1h-2zM24,25h2v1h-2zM27,25h1v1h-1zM0,26h1v1h-1zM2,26h3v1h-3zM6,26h1v1h-1zM8,26h5v1h-5zM16,26h1v1h-1zM18,26h1v1h-1zM20,26h2v1h-2zM23,26h1v1h-1zM26,26h1v1h-1zM28,26h1v1h-1zM0,27h1v1h-1zM6,27h1v1h-1zM12,27h1v1h-1zM14,27h2v1h-2zM18,27h1v1h-1zM20,27h2v1h-2zM23,27h3v1h-3zM27,27h1v1h-1zM0,28h7v1h-7zM8,28h1v1h-1zM12,28h2v1h-2zM16,28h2v1h-2zM19,28h2v1h-2zM23,28h1v1h-1zM27,28h1v1h-1z'
</script>

<template>
  <!-- Fixed white quiet zone keeps the QR scannable in both light and dark themes. -->
  <div class="inline-flex shrink-0 items-center justify-center rounded-md border border-border bg-white p-2">
    <svg
      :width="props.size"
      :height="props.size"
      viewBox="0 0 29 29"
      shape-rendering="crispEdges"
      role="img"
      :aria-label="i18n.t('messages:announcements.iosCompanion.qrAlt')"
    >
      <path
        :d="QR_PATH"
        fill="#000000"
      />
    </svg>
  </div>
</template>
