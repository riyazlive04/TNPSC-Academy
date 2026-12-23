// ─── "Install the app" banner ────────────────────────────────────────────────
// A slim strip across the top of every web page pointing at the Play listing.
// Mounted once in App.tsx, above the routes, so it shows on the dashboard, the
// public landing/answer-key pages and everything in between without each page
// having to opt in. (The static question archive carries its own copy of this
// strip — see scripts/qbank/render.mjs — because that tree is built outside
// Vite and renders no React.)
//
// It sits in the document FLOW rather than being fixed: the app shell's header
// is `sticky top-0` and the mobile tab bar is `fixed bottom-0`, so a pinned
// banner at either edge would cover chrome on every screen. In flow it pushes
// the page down by one row, scrolls away, and collides with nothing.
//
// Deliberately absent in three cases: inside the installed app, on iOS (the app
// is Android-only), and on the immersive screens — a live test owns the viewport
// and is proctored, so an ad for the app over the top of it is unthinkable.

import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Download, X } from 'lucide-react'
import { useT } from '../lib/i18n'
import { PLAY_STORE_URL, canInstallFromPlay } from '../lib/playStore'
import { trackInstallBannerClick } from '../lib/tracking'

const DISMISS_KEY = 'tnpsc:installBannerDismissed'
// Dismissing hides it for a fortnight rather than forever: the ask is small and
// a visitor who said "not now" in July is a fair person to ask again in August.
const DISMISS_MS = 14 * 24 * 60 * 60 * 1000

/** Screens that own the whole viewport (live tests, onboarding, staff desks). */
const HIDDEN_PATHS = [
  '/quiz',
  '/mock/quiz',
  '/flashcards/',
  '/welcome',
  '/language',
  '/complete-profile',
  '/payment-success',
  '/crm',
]

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY))
    return Number.isFinite(at) && at > 0 && Date.now() - at < DISMISS_MS
  } catch {
    // Private mode / blocked storage: treat it as "never dismissed" and show it.
    return false
  }
}

export default function InstallAppBanner() {
  const { t } = useT()
  const { pathname } = useLocation()
  const [hidden, setHidden] = useState(dismissedRecently)

  if (hidden || !canInstallFromPlay()) return null
  if (HIDDEN_PATHS.some((p) => (p.endsWith('/') ? pathname.startsWith(p) : pathname === p)))
    return null

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()))
    } catch {
      /* storage blocked — hiding for this session is enough */
    }
    setHidden(true)
  }

  return (
    <div className="border-b border-brand/20 bg-brand-soft">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2">
        <img
          src="/logo-mark.png"
          alt=""
          className="h-8 w-8 flex-shrink-0 rounded-lg object-contain"
        />
        <div className="min-w-0 flex-1">
          <p className="tamil truncate font-heading text-xs font-bold text-brand-dark sm:text-sm">
            {t('installBannerTitle')}
          </p>
          {/* The second line is the reason to bother; dropped on the narrowest
              phones, where the title + button already fill the row. */}
          <p className="tamil hidden truncate font-body text-2xs text-ink2 sm:block">
            {t('installBannerSub')}
          </p>
        </div>
        <a
          href={PLAY_STORE_URL}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => trackInstallBannerClick('global_banner')}
          className="press focus-ring tamil inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg bg-brand-gradient px-3 py-1.5 font-heading text-xs font-bold text-white shadow-brand"
        >
          <Download size={14} /> {t('installBannerCta')}
        </a>
        <button
          onClick={dismiss}
          aria-label={t('installBannerClose')}
          title={t('installBannerClose')}
          className="focus-ring grid h-7 w-7 flex-shrink-0 place-items-center rounded-lg text-brand-dark/60 transition hover:bg-tint hover:text-brand-dark active:scale-90"
        >
          <X size={15} />
        </button>
      </div>
    </div>
  )
}
