import { event } from 'vue-gtag'

export function trackDownload(platform: string, variant: string, url: string) {
  if (!import.meta.env.VITE_GA)
    return

  event('download_click', {
    platform,
    variant,
    link_url: url,
    transport_type: 'beacon',
  })
}
