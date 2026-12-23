// ─── Google Play install link ────────────────────────────────────────────────
// One definition of "where we send someone to install the app", shared by the
// global install banner and the public landing page. It used to be typed out in
// each place, which is how a store listing URL drifts.

import { Capacitor } from '@capacitor/core'

/** The Play listing. `pcampaignid` is Google's own web-referral tag. */
export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.tnpscmentor.app&pcampaignid=web_share'

/**
 * Whether it makes sense to ask this visitor to install from Play.
 *
 * No inside the installed app (they already did it), and no on iOS/iPadOS — the
 * app is Android-only, so a Play link there is a dead end. Everything else
 * (Android browsers, desktop) gets it: desktop can't install but the listing is
 * still where someone sends it to their phone from.
 */
export function canInstallFromPlay(): boolean {
  if (Capacitor.isNativePlatform()) return false
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || ''
  // iPadOS 13+ reports a Mac UA, so the touch-point count is what separates an
  // iPad from a desktop Safari.
  const iOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && typeof document !== 'undefined' && navigator.maxTouchPoints > 1)
  return !iOS
}
