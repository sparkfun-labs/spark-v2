/** Clicks counted in the Wrapped. Keep in step with EVENTS in functions/stats.ts */
export type TrackEvent =
  | 'story_end'
  | 'slide_copy'
  | 'card_share'
  | 'card_copy'
  | 'card_download'
  | 'surprise_open'
  | 'surprise_end'
  | 'surprise_telegram'
  | 'surprise_x'

/**
 * Counts a click, fire and forget. A beacon survives the page being left (a link opening, the tab closing);
 * text/plain keeps it a simple request. Never throws, never waits.
 */
export function track(event: TrackEvent, wallet?: string) {
  const body = JSON.stringify({ event, wallet })
  try {
    if (navigator.sendBeacon?.('/api/track', new Blob([body], { type: 'text/plain' }))) return
  } catch {
    // fall through to fetch
  }
  fetch('/api/track', { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).catch(() => {})
}
