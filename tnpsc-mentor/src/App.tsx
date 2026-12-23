import { lazy, Suspense, useEffect, useState } from 'react'
import type { ReactElement } from 'react'
import { Link, Navigate, Route, Routes, useNavigate, useLocation, useOutlet } from 'react-router-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Compass, Home, Loader2, Wrench } from 'lucide-react'
import {
  useAuthStore,
  selectIsAdmin,
  selectIsSuperAdmin,
  selectIsTelecaller,
} from './store/authStore'
import { useAuthConfigStore } from './store/authConfigStore'
import { useThemeStore } from './store/themeStore'
import { useUpsellStore } from './store/upsellStore'
import { api, warmApi } from './lib/api'
import { installCopyGuard } from './lib/copyGuard'
import { trackPageView, trackViewContent } from './lib/tracking'
import { pageVariants } from './lib/motion'
import { useT } from './lib/i18n'
import AppLayout from './components/Layout/AppLayout'
import ProtectedRoute from './components/Layout/ProtectedRoute'
import { prefetchRoutes, PREFETCH_ON_BOOT } from './lib/routePrefetch'
import { useNativeBootstrap } from './hooks/useNativeBootstrap'
import { useSduiStore } from './lib/sdui/client'
import ScrollToTop from './components/ScrollToTop'
import SmoothScroll from './components/SmoothScroll'
import UpdatePrompt from './components/UpdatePrompt'
import BackButtonGuard from './components/BackButtonGuard'
import OfflineBanner from './components/OfflineBanner'
import InstallAppBanner from './components/InstallAppBanner'
import { getConsent } from './lib/cookieConsent'
import PushPrimer from './components/Onboarding/PushPrimer'
import Toaster from './components/UI/Toaster'
import PaymentReturnNotice from './components/PaymentReturnNotice'
import LogoLoader from './components/UI/LogoLoader'

// The forced-upsell overlay ships in its own chunk (it drags in the purchase
// cards + Razorpay plumbing) and is only fetched the first time a paywall
// actually opens it - never on app boot.
const UpsellModal = lazy(() => import('./components/UI/UpsellModal'))

/** Mounts the upsell chunk on demand: nothing rendered (or downloaded) until
 * some gate calls upsell.credits()/premium()/bundle(). */
function UpsellOutlet() {
  const open = useUpsellStore((s) => s.open)
  if (!open) return null
  return (
    <Suspense fallback={null}>
      <UpsellModal />
    </Suspense>
  )
}

// Route-based code splitting: each page ships as its own chunk and is fetched
// only when the user navigates to it, instead of bundling all ~30 pages into
// the initial download. This is the main lever on first-load weight.
const LoginPage = lazy(() => import('./pages/LoginPage'))
const RegisterPage = lazy(() => import('./pages/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))
const CompleteProfilePage = lazy(() => import('./pages/CompleteProfilePage'))
const LanguageScreen = lazy(() => import('./pages/LanguageScreen'))
const WelcomeIntroPage = lazy(() => import('./pages/WelcomeIntroPage'))
const TestArenaPage = lazy(() => import('./pages/TestArenaPage'))
const PyqGroupChooserPage = lazy(() => import('./pages/PyqGroupChooserPage'))
const PreviousYearPage = lazy(() => import('./pages/PreviousYearPage'))
const PyqGroupPage = lazy(() => import('./pages/PyqGroupPage'))
const PyqSectionPage = lazy(() => import('./pages/PyqSectionPage'))
const HistoryPeriodsPage = lazy(() => import('./pages/HistoryPeriodsPage'))
const PyqAptitudePage = lazy(() => import('./pages/PyqAptitudePage'))
const SamacheerPage = lazy(() => import('./pages/SamacheerPage'))
const SubjectPracticePage = lazy(() => import('./pages/SubjectPracticePage'))
const CurrentAffairsPage = lazy(() => import('./pages/CurrentAffairsPage'))
const CaQuestionsPage = lazy(() => import('./pages/CaQuestionsPage'))
// Resolvers behind the shareable CA deep links (lib/shareLinks.ts). Their own
// chunks: reached only by someone following a link, never on a normal session.
const CaMagazineLinkPage = lazy(() => import('./pages/CaMagazineLinkPage'))
const CaTestLinkPage = lazy(() => import('./pages/CaTestLinkPage'))
const AptitudePage = lazy(() => import('./pages/AptitudePage'))
const QuizInstructionsPage = lazy(() => import('./pages/QuizInstructionsPage'))
const QuizPage = lazy(() => import('./pages/QuizPage'))
const AdminQuestionsPage = lazy(() => import('./pages/AdminQuestionsPage'))
const AdminReportsPage = lazy(() => import('./pages/AdminReportsPage'))
const AdminQuestionSearchPage = lazy(() => import('./pages/AdminQuestionSearchPage'))
const ResultPage = lazy(() => import('./pages/ResultPage'))
const InsightsPage = lazy(() => import('./pages/InsightsPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const MaterialsPage = lazy(() => import('./pages/MaterialsPage'))
const RevisionPage = lazy(() => import('./pages/RevisionPage'))
const MockTestPage = lazy(() => import('./pages/MockTestPage'))
const MockInstructionsPage = lazy(() => import('./pages/MockInstructionsPage'))
const MockQuizPage = lazy(() => import('./pages/MockQuizPage'))
const TestSeriesPage = lazy(() => import('./pages/TestSeriesPage'))
const VettriPage = lazy(() => import('./pages/VettriPage'))
const PaymentSuccessPage = lazy(() => import('./pages/PaymentSuccessPage'))
const SetupPage = lazy(() => import('./pages/SetupPage'))
const ThirukuralQuizPage = lazy(() => import('./pages/ThirukuralQuizPage'))
const DailyPage = lazy(() => import('./pages/DailyPage'))
const FlashcardDeck = lazy(() => import('./pages/FlashcardDeck'))
const BookmarksPage = lazy(() => import('./pages/BookmarksPage'))
const MessagesPage = lazy(() => import('./pages/MessagesPage'))
const SuperAdminPage = lazy(() => import('./pages/SuperAdminPage'))
const SduiScreenPage = lazy(() => import('./pages/SduiScreenPage'))
const CrmPage = lazy(() => import('./pages/CrmPage'))
// LandingPage is deliberately NOT imported or routed. Since the 2026-10-06 URL
// change the main domain's `/` is the static question archive (nginx serves
// questions/index.html there), and the web app is entered at /app. The page
// itself is kept in src/pages/LandingPage.tsx: restoring it is this import
// plus a <Route> back on whatever path it should answer.
const RankBoosterLandingPage = lazy(() => import('./pages/RankBoosterLandingPage'))
const Group1LandingPage = lazy(() => import('./pages/Group1LandingPage'))
const MockPackLandingPage = lazy(() => import('./pages/MockPackLandingPage'))
const TargetG2LandingPage = lazy(() => import('./pages/TargetG2LandingPage'))
const AnswerKeyPage = lazy(() => import('./pages/AnswerKeyPage'))
const PastAnswerKeyPage = lazy(() => import('./pages/PastAnswerKeyPage'))
const Group4NotificationPage = lazy(() => import('./pages/Group4NotificationPage'))
const PolicyPage = lazy(() => import('./pages/PolicyPage'))

interface RouteDef {
  path: string
  element: ReactElement
  role?: 'admin' | 'superadmin' | 'crm'
}

/**
 * Authenticated routes that render inside the app chrome (header + tab bar).
 * The shell is mounted ONCE for all of them (see AppShell) — switching tabs
 * swaps only the content, so the nav never unmounts, re-renders its whole tree
 * or flashes. Every page here renders its own content directly; none of them
 * mount AppLayout themselves.
 */
const SHELL_ROUTES: RouteDef[] = [
  { path: '/test-arena', element: <TestArenaPage /> },
  { path: '/test-arena/pyq', element: <PyqGroupChooserPage /> },
  { path: '/test-arena/pyq/group1', element: <PreviousYearPage /> },
  { path: '/test-arena/pyq/history', element: <HistoryPeriodsPage /> },
  { path: '/test-arena/pyq/aptitude', element: <PyqAptitudePage /> },
  // The section-wise groups (group2 | group4) share one pair of pages, driven by
  // PYQ_GROUPS. Declared after the static /pyq/* routes above; React Router ranks
  // static segments over dynamic ones, so those keep winning. An unknown :group
  // redirects to the chooser.
  { path: '/test-arena/pyq/:group', element: <PyqGroupPage /> },
  { path: '/test-arena/pyq/:group/:section', element: <PyqSectionPage /> },
  { path: '/test-arena/subjects', element: <SubjectPracticePage /> },
  // Samacheer is hidden from the dashboard but its route is kept for direct/admin
  // access (its data currently lives in questions_backup).
  { path: '/test-arena/samacheer', element: <SamacheerPage /> },
  { path: '/test-arena/current-affairs', element: <CurrentAffairsPage /> },
  { path: '/test-arena/ca-questions', element: <CaQuestionsPage /> },
  // Shareable deep links into ONE Current-Affairs issue / ONE day's paper.
  // Inside the shell (not bare) so a recipient who follows a link keeps the
  // nav and can carry on into the rest of the app instead of dead-ending on a
  // lone reader. The dateless forms open the newest published one.
  { path: '/ca/magazine', element: <CaMagazineLinkPage /> },
  { path: '/ca/magazine/:date', element: <CaMagazineLinkPage /> },
  { path: '/ca/test', element: <CaTestLinkPage /> },
  { path: '/ca/test/:date', element: <CaTestLinkPage /> },
  { path: '/test-arena/aptitude', element: <AptitudePage /> },
  { path: '/test-arena/thirukural', element: <ThirukuralQuizPage /> },
  { path: '/quiz/instructions', element: <QuizInstructionsPage /> },
  { path: '/admin/questions', element: <AdminQuestionsPage /> },
  { path: '/admin/reports', element: <AdminReportsPage />, role: 'admin' },
  { path: '/admin/question-search', element: <AdminQuestionSearchPage />, role: 'admin' },
  { path: '/result', element: <ResultPage /> },
  { path: '/insights', element: <InsightsPage /> },
  { path: '/profile', element: <ProfilePage /> },
  { path: '/materials', element: <MaterialsPage /> },
  { path: '/revision', element: <RevisionPage /> },
  { path: '/mock', element: <MockTestPage /> },
  { path: '/mock/instructions', element: <MockInstructionsPage /> },
  { path: '/test-series', element: <TestSeriesPage /> },
  { path: '/vettri', element: <VettriPage /> },
  { path: '/setup', element: <SetupPage /> },
  { path: '/daily', element: <DailyPage /> },
  { path: '/bookmarks', element: <BookmarksPage /> },
  { path: '/messages', element: <MessagesPage /> },
  { path: '/superadmin', element: <SuperAdminPage />, role: 'superadmin' },
  // Screens that exist only as a published layout — no page component, no
  // release. See docs/SDUI.md; a key with nothing published renders a 404-ish
  // empty state, which is the normal end of a campaign rather than a fault.
  { path: '/s/:key', element: <SduiScreenPage /> },
]

/**
 * Authenticated routes that own the whole viewport — the live test screens and
 * the one-off setup steps. No chrome, and no cross-fade either: a test must
 * appear the instant it is ready.
 */
const BARE_ROUTES: RouteDef[] = [
  { path: '/complete-profile', element: <CompleteProfilePage /> },
  { path: '/language', element: <LanguageScreen /> },
  // The first-run intro slides ("what's in the app"): own the whole viewport so
  // nothing of the app is visible behind them until the walkthrough is done.
  { path: '/welcome', element: <WelcomeIntroPage /> },
  { path: '/quiz', element: <QuizPage /> },
  { path: '/mock/quiz', element: <MockQuizPage /> },
  // The flashcard viewer hijacks the screen the way a test does — the swipe
  // gesture needs the full viewport, and the tab bar would sit under the thumb.
  { path: '/flashcards/:deckId', element: <FlashcardDeck /> },
  { path: '/payment-success', element: <PaymentSuccessPage /> },
  // The telecaller lead desk owns the whole viewport: its users are staff, not
  // aspirants, so the student header and tab bar would be dead weight (and a
  // pile of tiles they have no access to). Its own chrome ships inside the page.
  { path: '/crm', element: <CrmPage />, role: 'crm' },
]

export default function App() {
  const init = useAuthStore((s) => s.init)

  // Native-only launch work: edge-to-edge chrome, splash dismissal, recovery of
  // any purchase the store charged for but our server never recorded, push-token
  // refresh, and deep-link handling. No-ops entirely on the web build.
  useNativeBootstrap()

  // Bootstrap the Supabase session once on mount, and warm the API connection
  // in parallel (DNS/TLS pre-connect — the VPS API is always-on). Also wire
  // the theme store (re-apply + listen for OS light/dark changes).
  useEffect(() => {
    useThemeStore.getState().init()
    warmApi()
    init()
    void useAuthConfigStore.getState().init()
    // Server-driven layouts: one small read that every SDUI slot on every
    // screen shares. Paints from the device's cached copy first and refreshes
    // behind it, and a failure (or a server that predates the endpoint) simply
    // leaves every slot showing the UI baked into this build.
    void useSduiStore.getState().load()
    // Block copy/cut/paste/long-press selection app-wide in the installed app.
    installCopyGuard()
    // Cookie/tracker consent is auto-accepted (no banner) — this both reads
    // and, on a first visit, records the choice and kicks off GTM/Clarity/Pixel.
    getConsent()
  }, [init])

  // Warm the chunks for the most-likely next screens during browser idle time,
  // so moving between pages is instant instead of hitting the Suspense spinner.
  // Vite dedupes these against the lazy() loaders above - no double download.
  // Every nav tab is covered, because a tab tap is the navigation that must
  // never wait on a download (routePrefetch also warms one on tap/hover).
  useEffect(() => {
    const prefetch = () => prefetchRoutes(PREFETCH_ON_BOOT)
    const ric = window.requestIdleCallback
    if (ric) {
      const id = ric(prefetch)
      return () => window.cancelIdleCallback?.(id)
    }
    const id = window.setTimeout(prefetch, 1500)
    return () => window.clearTimeout(id)
  }, [])

  return (
    <>
    <ScrollToTop />
    <SmoothScroll />
    {/* Sits ABOVE the routes in the flow, so it is the first row of every web
        page. Renders nothing inside the installed app or on iOS. */}
    <InstallAppBanner />
    <Suspense fallback={<PageLoader />}>
      <AnimatedRoutes />
    </Suspense>
    <UpdatePrompt />
    <OfflineBanner />
    <BackButtonGuard />
    <PushPrimer />
    <Toaster />
    <PaymentReturnNotice />
    <UpsellOutlet />
    </>
  )
}

/**
 * The persistent app shell. Mounted once for every chrome route, so the header
 * and tab bar survive navigation: only the content inside cross-fades. That is
 * what makes a tab tap feel instant — nothing in the chrome unmounts, refetches
 * or re-animates.
 */
function AppShell() {
  return (
    <AppLayout>
      {/* A Suspense boundary INSIDE the shell: when a page's chunk still has to
          be fetched, only the content area waits — the chrome stays on screen
          instead of the whole app dropping to a full-screen loader. */}
      <Suspense fallback={<ContentLoader />}>
        <AnimatedOutlet />
      </Suspense>
    </AppLayout>
  )
}

/** The matched child route, cross-faded on change. `useOutlet()` (not <Outlet/>)
 * is what makes this correct: it hands us the element for the CURRENT match, so
 * the outgoing screen AnimatePresence is still holding keeps rendering its own
 * content instead of flipping to the incoming page mid-exit. */
function AnimatedOutlet() {
  const location = useLocation()
  const reduce = useReducedMotion()
  const outlet = useOutlet()

  if (reduce) return outlet

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={location.pathname}
        variants={pageVariants}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        {outlet}
      </motion.div>
    </AnimatePresence>
  )
}

// Always reachable even while maintenance mode is on — an admin has to be
// able to get to /login to prove their role (see MaintenancePage's own link
// there too). Kept deliberately narrow: /register stays gated, since new
// signups shouldn't land mid-maintenance.
const MAINTENANCE_EXEMPT_PATHS = new Set(['/login', '/forgot-password', '/reset-password'])

/** The route table. Chrome routes are nested under the shell (which owns the
 * transition); immersive screens render straight, with no animation at all. */
function AnimatedRoutes() {
  const location = useLocation()
  const maintenanceMode = useAuthConfigStore((s) => s.maintenanceMode)
  const authLoading = useAuthStore((s) => s.loading)
  const realIsAdmin = useAuthStore(selectIsAdmin)
  const realIsSuperAdmin = useAuthStore(selectIsSuperAdmin)
  const realIsTelecaller = useAuthStore(selectIsTelecaller)

  // SPA page-view tracking: GTM/GA4/Meta only fire a pageview on the initial
  // HTML load, so every client-side route change here must be reported by hand.
  // Keyed on the full path+search so each navigation pushes exactly one event.
  useEffect(() => {
    trackPageView(location.pathname + location.search)
  }, [location.pathname, location.search])

  // Real (unmasked) role — "preview as student" must never lock an admin out
  // of their own maintenance window. !authLoading guards the moment right
  // after a real admin's session bootstraps, so they don't flash this page.
  // Telecallers are exempt too, but only ON the desk: maintenance closes the
  // student app, and the lead desk is a separate internal tool whose leads keep
  // arriving throughout a deploy (the API gate mirrors this — see
  // middleware/maintenance.ts).
  if (
    maintenanceMode &&
    !authLoading &&
    !realIsAdmin &&
    !realIsSuperAdmin &&
    !(realIsTelecaller && location.pathname === '/crm') &&
    !MAINTENANCE_EXEMPT_PATHS.has(location.pathname)
  ) {
    return <MaintenancePage />
  }

  return (
    <Routes location={location}>
      {/* The app's front door. `/app` is the link we hand out; `/` answers the
          same way for the two surfaces the apex's static root never reaches —
          the app subdomain and the installed APK (see AppEntry). */}
      <Route path="/app" element={<AppEntry />} />
      <Route path="/" element={<AppEntry />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      {/* The Group II/IIA links skip the public landing page and open the
          app's Test Series page on its Group II/IIA tab, where the ₹1,249
          banner is the purchase (see Group2SeriesLink). RankBoosterLandingPage
          is kept in the tree for the mock-pack links below, so restoring it
          here is one route away. Both shapes of the dedicated link are kept
          (RANK_BOOSTER_BUY_PATHS in lib/authRouting) because both are already
          in circulation. */}
      <Route path="/rank-booster" element={<Group2SeriesLink />} />
      <Route path="/group-2-test-series" element={<Group2SeriesLink />} />
      <Route path="/rank-booster/group-2-test-series" element={<Group2SeriesLink />} />

      {/* The shareable pay link for the ₹399 Group 1 Mock Test Pack. Renders
          THIS page with the confirm sheet already open over it, rather than a
          page of its own: a buyer handed a bare payment card has nothing to
          judge the offer against, where the landing page behind the sheet is
          the pitch. Two paths because the link is handed out in both shapes;
          both are real routes, not redirects, so a buyer who has to sign up
          mid-checkout returns to the exact URL they were sent
          (MOCK_PACK_BUY_PATHS in lib/authRouting). */}
      <Route path="/mock-test-pack" element={<RankBoosterLandingPage />} />
      <Route path="/rank-booster/mock-test-pack" element={<RankBoosterLandingPage />} />

      {/* Standalone public enrollment page for the two Group 1 products - the
          13-paper Test Series (Test Marathon 2026) and the 6-paper Mock Test
          Pack - side by side, since an aspirant choosing between them is
          choosing between exactly these two. Same shape as /rank-booster:
          purchasable directly once signed in, or via sign-up-then-return for a
          brand-new visitor. */}
      <Route path="/group-1" element={<Group1LandingPage />} />

      {/* The two shareable pay links for that page, each opening it on one
          offer's price banner with that offer's confirm sheet already up. Two
          paths apiece so a link handed out in either shape works, and both are
          real routes rather than redirects, so a buyer who has to sign up
          mid-checkout returns to the exact URL they were sent
          (GROUP1_SERIES_BUY_PATHS / GROUP1_MOCK_BUY_PATHS in lib/authRouting). */}
      <Route path="/group-1-test-series" element={<Group1LandingPage />} />
      <Route path="/group-1/test-series" element={<Group1LandingPage />} />
      <Route path="/group-1-mock-test" element={<Group1LandingPage />} />
      <Route path="/group-1/mock-test" element={<Group1LandingPage />} />

      {/* The ₹399 Mock Test Pack on a page of its own, sized to one screen:
          the offer, the price and the pay button with no scrolling. Unlike the
          routes above it sells nothing else, so it is the link to hand someone
          who has already decided. Product-named canonical path plus two short
          price-named aliases for ads (MOCK_PACK_399_PATHS in lib/authRouting). */}
      <Route path="/group-1-mock-pack" element={<MockPackLandingPage />} />
      <Route path="/mock-399" element={<MockPackLandingPage />} />
      <Route path="/399" element={<MockPackLandingPage />} />

      {/* The two Target Group 2 2026 pay links, ₹849 each. NOT two shapes of
          one link: the English and the Tamil track are separate purchases, and
          the link a buyer is handed is how they pick their language paper — so
          these must never redirect to each other or collapse into a chooser
          (TARGET_G2_*_BUY_PATHS in lib/authRouting). Each has a second path
          shape because both get shared, and both are real routes so a buyer who
          signs up mid-checkout returns to the exact URL they were sent. */}
      <Route path="/target-group-2-english" element={<TargetG2LandingPage track="english" />} />
      <Route path="/target-group-2/english" element={<TargetG2LandingPage track="english" />} />
      <Route path="/target-group-2-tamil" element={<TargetG2LandingPage track="tamil" />} />
      <Route path="/target-group-2/tamil" element={<TargetG2LandingPage track="tamil" />} />

      {/* Public, indexable TNPSC Group 4 2026 notification page. The short
          links are real routes rendering the same page, so each gets its own
          link preview; the page points the canonical tag at the long URL
          (lib/group4Notification). */}
      <Route path="/group-4-notification-2026" element={<Group4NotificationPage />} />
      <Route path="/group-4-notification" element={<Group4NotificationPage />} />
      <Route path="/group-4-vacancy-2026" element={<Group4NotificationPage />} />

      {/* Public, indexable answer-key hubs — one per exam group, with a switcher
          between them (downloads after each exam). The short links are real
          routes rendering the same page, so each gets its own link preview;
          the page points the canonical tag at the long URL (lib/answerKeyGroups). */}
      <Route path="/tnpsc-group-1-answer-key-2026" element={<AnswerKeyPage group="group1" />} />
      <Route path="/group-1-answer-key" element={<AnswerKeyPage group="group1" />} />
      <Route path="/answer-key" element={<AnswerKeyPage group="group1" />} />
      <Route path="/tnpsc-group-2-answer-key-2026" element={<AnswerKeyPage group="group2" />} />
      <Route path="/group-2-answer-key" element={<AnswerKeyPage group="group2" />} />
      <Route path="/tnpsc-group-4-answer-key-2026" element={<AnswerKeyPage group="group4" />} />
      <Route path="/group-4-answer-key" element={<AnswerKeyPage group="group4" />} />

      {/* Past-year answer-key pages: the exam already happened, so there is no
          PDF pipeline — the CTA sends the visitor into the real PYQ bank for
          that year (lib/answerKeyGroups PAST_ANSWER_KEY_PAGES). */}
      <Route path="/tnpsc-group-1-answer-key-2025" element={<PastAnswerKeyPage pastKey="group1-2025" />} />
      <Route path="/tnpsc-group-1-answer-key-2024" element={<PastAnswerKeyPage pastKey="group1-2024" />} />
      <Route path="/tnpsc-group-1-answer-key-2022" element={<PastAnswerKeyPage pastKey="group1-2022" />} />
      <Route path="/tnpsc-group-2-answer-key-2025" element={<PastAnswerKeyPage pastKey="group2-2025" />} />
      <Route path="/tnpsc-group-2-answer-key-2024" element={<PastAnswerKeyPage pastKey="group2-2024" />} />
      <Route path="/tnpsc-group-4-answer-key-2025" element={<PastAnswerKeyPage pastKey="group4-2025" />} />
      <Route path="/tnpsc-group-4-answer-key-2024" element={<PastAnswerKeyPage pastKey="group4-2024" />} />

      {/* Public policy pages (linked from the landing footer) */}
      <Route path="/privacy" element={<PolicyPage slug="privacy" />} />
      <Route path="/guidelines" element={<PolicyPage slug="guidelines" />} />
      <Route path="/payment-policy" element={<PolicyPage slug="payment" />} />
      <Route path="/refund-policy" element={<PolicyPage slug="refund" />} />
      {/* Google Play's User Data policy requires a PUBLIC, no-install-needed URL
          where account deletion can be requested. This route is the value that
          goes in the Play Console Data safety form. */}
      <Route path="/delete-account" element={<PolicyPage slug="delete-account" />} />

      {/* Protected, inside the persistent chrome */}
      <Route element={<AppShell />}>
        {SHELL_ROUTES.map(({ path, element, role }) => (
          <Route
            key={path}
            path={path}
            element={<ProtectedRoute role={role}>{element}</ProtectedRoute>}
          />
        ))}
      </Route>

      {/* Protected, full-viewport */}
      {BARE_ROUTES.map(({ path, element, role }) => (
        <Route
          key={path}
          path={path}
          element={<ProtectedRoute role={role}>{element}</ProtectedRoute>}
        />
      ))}

      {/* The public question archive (tnpscmentors.in/questions/) is thousands
          of pre-rendered static pages served by nginx, not routes in this app.
          A signed-in reader arrives here only via ?from=/questions/..., which
          the post-auth router hands to navigate() — a client-side move that
          would land on NotFound because React Router owns the URL once the SPA
          has booted. Handing it back to the browser makes nginx serve the real
          page. See lockedExplanation() in scripts/qbank/render.mjs. */}
      <Route path="/questions/*" element={<LeaveToStaticSite />} />
      {/* Same for the public current-affairs archive (scripts/ca-archive). */}
      <Route path="/current-affairs/*" element={<LeaveToStaticSite />} />

      {/* Fallback. The public practice pages (/practicemcq-<topic>, /notespdf-<topic>,
          scripts/practice) are static files too, reached here after sign-in via ?from=. */}
      <Route path="*" element={<StaticPageFallback />} />
    </Routes>
  )
}

/** The web app's front door, mounted at BOTH "/app" and "/": signed-in users go
 * straight to their first screen, everyone else to sign-in. It waits for the
 * initial session bootstrap so a logged-in user is never bounced to /login on a
 * hard refresh.
 *
 * Why two paths. Since 2026-10-06 the public site's root IS the question
 * archive: nginx answers tnpscmentors.in/ with the pre-rendered
 * questions/index.html, so this component is simply never reached there, and
 * /app is the link we hand out to open the app. It still has to answer "/",
 * because two surfaces load the SPA at the root and have no static archive in
 * front of them — app.tnpscmentors.in (the logged-in product host) and the
 * installed APK, whose WebView boots at "/".
 *
 * The public landing page it used to render for logged-out web visitors is
 * unrouted (see the note where its import was); the archive is the marketing
 * front door now, and its own header links here. */
function AppEntry() {
  const user = useAuthStore((s) => s.user)
  const loading = useAuthStore((s) => s.loading)
  const isTelecaller = useAuthStore(selectIsTelecaller)
  if (loading) return <PageLoader />
  // Telecallers have no arena — send them straight to the desk rather than
  // through a redirect the ProtectedRoute would have to undo.
  if (user) return <Navigate to={isTelecaller ? '/crm' : '/test-arena'} replace />
  return <Navigate to="/login" replace />
}

/** The Group II/IIA links (/rank-booster, /group-2-test-series and its nested
 * alias): straight into the Test Series page on its Group II/IIA tab.
 *
 * A guest goes to signup first, since these links are handed to people who
 * have not bought yet. The destination rides in ?from= rather than router
 * state so it survives an in-app browser (Instagram, WhatsApp) handing the
 * page to the real one. It carries no ?tab because sanitizeFromPath only
 * accepts a bare path, and Group II/IIA is the hub's default tab anyway.
 *
 * ViewContent still fires here so ad reporting keeps counting arrivals on the
 * link, as it did when the landing page sat at these URLs. */
function Group2SeriesLink() {
  const user = useAuthStore((s) => s.user)
  const loading = useAuthStore((s) => s.loading)
  useEffect(() => {
    trackViewContent({ contentName: 'Group2TestSeriesPayLink', contentCategory: 'landing' })
  }, [])
  if (loading) return <PageLoader />
  if (user) return <Navigate to="/test-series?tab=rankbooster" replace />
  return <Navigate to="/register?from=/test-series" replace />
}

/** Full-screen fallback — only for screens that own the whole viewport (auth,
 * landing, live tests) and for the initial boot. */
function PageLoader() {
  return (
    <div className="grid min-h-screen place-items-center bg-canvas">
      <LogoLoader size={64} />
    </div>
  )
}

/** In-shell fallback: fills the content area only, so the header and tab bar
 * stay put while a page chunk arrives. Sized to roughly a screen so the layout
 * doesn't collapse and bounce when the page lands. */
function ContentLoader() {
  return (
    <div className="grid min-h-[60vh] place-items-center">
      <LogoLoader size={56} />
    </div>
  )
}

/** Full-screen page shown to non-admins while superadmin-controlled
 * maintenance mode is on (see AnimatedRoutes' gate above). */
function MaintenancePage() {
  const { t } = useT()
  const [retrying, setRetrying] = useState(false)

  const retry = async () => {
    setRetrying(true)
    try {
      const settings = await api.appSettings()
      useAuthConfigStore.setState({ maintenanceMode: settings.maintenance_mode })
    } catch {
      // Stay on this screen either way — the button just stops spinning.
    } finally {
      setRetrying(false)
    }
  }

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-canvas px-5 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-hero bg-tint-violet">
        <Wrench size={30} className="text-primary" />
      </span>
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
          {t('maintenanceTitle')}
        </h1>
        <p className="mx-auto mt-2 max-w-xs font-body text-sm leading-relaxed text-muted">
          {t('maintenanceBody')}
        </p>
      </div>
      <button
        onClick={retry}
        disabled={retrying}
        className="btn-brand flex items-center gap-2 px-6 py-3 text-sm disabled:opacity-60"
      >
        {retrying && <Loader2 size={16} className="animate-spin" />}
        {t('retry')}
      </button>
      <Link to="/login" className="font-body text-xs text-muted underline underline-offset-2">
        {t('maintenanceAdminSignIn')}
      </Link>
    </div>
  )
}

/**
 * Hand a static-site URL back to the browser.
 *
 * replace() rather than assign() so the back button returns to wherever the
 * reader came from rather than to this invisible hop. The one-shot sessionStorage
 * guard matters because /questions/<missing> falls through nginx's try_files to
 * this SPA: without it, that URL would bounce between the browser and the router
 * forever instead of showing the not-found page once.
 */
function LeaveToStaticSite() {
  const target = window.location.pathname + window.location.search
  const bounced = (() => {
    try {
      return sessionStorage.getItem('static-bounce') === target
    } catch {
      return false
    }
  })()

  useEffect(() => {
    if (bounced) return
    try {
      sessionStorage.setItem('static-bounce', target)
    } catch {
      // Private mode: the guard is unavailable, so skip the hop entirely rather
      // than risk a loop.
      return
    }
    window.location.replace(target)
  }, [bounced, target])

  return bounced ? <NotFound /> : null
}

const STATIC_PAGE = /^\/(?:practicemcq|notespdf)-[a-z0-9]+(?:-[a-z0-9]+)*\/?$/

function StaticPageFallback() {
  return STATIC_PAGE.test(useLocation().pathname) ? <LeaveToStaticSite /> : <NotFound />
}

function NotFound() {
  const navigate = useNavigate()
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-canvas px-5 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-hero bg-tint-violet">
        <Compass size={30} className="text-primary" />
      </span>
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Page not found</h1>
        <p className="mx-auto mt-2 max-w-xs font-body text-sm leading-relaxed text-muted">
          The page you're looking for doesn't exist or may have moved.
        </p>
      </div>
      <button onClick={() => navigate('/test-arena')} className="btn-brand px-6 py-3 text-sm">
        <Home size={16} /> Go to Home
      </button>
    </div>
  )
}
