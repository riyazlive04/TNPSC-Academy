import express from 'express'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import rateLimit from 'express-rate-limit'
import { config, isAllowedOrigin } from './config.js'
import { requestLog } from './middleware/requestLog.js'
import { auditAdmin } from './middleware/auditAdmin.js'
import { startAuditRetention } from './lib/audit.js'
import { securityAlertsEnabled, raise } from './lib/securityAlerts.js'
import { startCaMonthlyAutoPublish } from './lib/caMonthlyAutoPublish.js'

import authRoutes from './routes/auth.js'
import questionRoutes from './routes/questions.js'
import testRoutes from './routes/tests.js'
import reviewRoutes from './routes/reviews.js'
import flashcardRoutes from './routes/flashcards.js'
import revisionRoutes from './routes/revisions.js'
import messageRoutes from './routes/messages.js'
import bookmarkRoutes from './routes/bookmarks.js'
import profileRoutes from './routes/profile.js'
import analyticsRoutes from './routes/analytics.js'
import adminRoutes from './routes/admin.js'
import superadminRoutes from './routes/superadmin.js'
import feedbackRoutes from './routes/feedback.js'
import paymentRoutes, { paymentCallbackRouter } from './routes/payments.js'
import iapRoutes from './routes/iap.js'
import couponRoutes from './routes/coupons.js'
import notificationRoutes from './routes/notifications.js'
import alertRoutes from './routes/alerts.js'
import thirukuralRoutes from './routes/thirukural.js'
import practiceRoutes from './routes/practice.js'
import guestRoutes from './routes/guest.js'
import materialRoutes from './routes/materials.js'
import caMagazineRoutes from './routes/caMagazine.js'
import caQuestionsRoutes from './routes/caQuestions.js'
import caTelegramRoutes from './routes/caTelegram.js'
import caWhatsappRoutes from './routes/caWhatsapp.js'
import creditRoutes from './routes/credits.js'
import crmRoutes from './routes/crm.js'
import appRoutes from './routes/app.js'
import telegramRoutes from './routes/telegram.js'
import clientErrorRoutes from './routes/clientErrors.js'
import { maintenanceGate } from './middleware/maintenance.js'

const app = express()

// Nginx fronts the API on the VPS and sets X-Forwarded-For/Proto (see
// deploy/nginx-tnpsc.conf). Trust the first proxy hop so req.ip is the real
// client IP and express-rate-limit stops throwing ERR_ERL_UNEXPECTED_X_FORWARDED_FOR
// (which was 500-ing every request, including sign-in). '1' = trust exactly one
// proxy (Nginx).
app.set('trust proxy', 1)

app.use(helmet())
app.use(
  cors({
    // Supports exact origins (the app + main + www domains) and `*` wildcards
    // within a single DNS label. An origin that isn't allowed simply gets no CORS
    // headers → the browser blocks it, which is the intended behaviour.
    origin: (origin, cb) => cb(null, isAllowedOrigin(origin)),
    // The WEB client holds its refresh token in an HttpOnly cookie, so credentialed
    // requests must be allowed. cors echoes the exact (allowed) Origin and sets
    // Access-Control-Allow-Credentials — it never uses `*` with credentials. The
    // native app keeps using a Bearer token and doesn't rely on the cookie.
    credentials: true,
  })
)
app.use(express.json({ limit: '2mb' }))
app.use(cookieParser())

// Access log + live 403/429/5xx detectors. Mounted BEFORE the routes so it sees
// every request, and it reports on 'finish' so req.userId (set later, by
// requireAuth) is populated by the time the line is written.
app.use(requestLog)

// Gentle global rate limit; auth endpoints get a stricter one below.
app.use(
  '/api',
  rateLimit({ windowMs: 60_000, max: 300, standardHeaders: true, legacyHeaders: false })
)
app.use(
  '/api/auth',
  rateLimit({ windowMs: 60_000, max: 30, standardHeaders: true, legacyHeaders: false })
)

app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))

app.use('/api/auth', authRoutes)
// Self-authenticating (webhook secret) / the Telegram fallback for signup
// phone-verification — mounted alongside /api/auth, ahead of the maintenance
// gate below, so that OTP channel isn't blocked while WhatsApp's (inside
// /api/auth) isn't either.
app.use('/api/telegram', telegramRoutes)
// Razorpay's redirect-mode return (iPhones, in-app browsers). Self-authenticating
// by signature, and ahead of the maintenance gate because the buyer has already
// been charged by the time it arrives — see paymentCallbackRouter.
app.use('/api/payments/callback', paymentCallbackRouter)

// Closes the app to everyone except admins/superadmins when maintenance mode
// is on (superadmin console → toggle). Everything mounted above this line
// (auth, telegram) stays reachable regardless — an admin has to be able to
// log in to prove their role. Everything below is gated.
app.use('/api', maintenanceGate)

app.use('/api/questions', questionRoutes)
app.use('/api/tests', testRoutes)
app.use('/api/reviews', reviewRoutes)
app.use('/api/flashcards', flashcardRoutes)
app.use('/api/revisions', revisionRoutes)
app.use('/api/messages', messageRoutes)
app.use('/api/bookmarks', bookmarkRoutes)
app.use('/api/profile', profileRoutes)
app.use('/api/analytics', analyticsRoutes)
// Every privileged call is recorded in audit_log — mounted as middleware rather
// than per-handler so no admin route can be added later without a trail.
app.use('/api/admin', auditAdmin, adminRoutes)
app.use('/api/superadmin', auditAdmin, superadminRoutes)
app.use('/api/feedback', feedbackRoutes)
app.use('/api/payments', paymentRoutes)
// Store billing (App Store / Play). Mounted separately from /api/payments so it
// stays reachable when Razorpay is unconfigured — the native apps have no
// Razorpay fallback to degrade to.
app.use('/api/iap', iapRoutes)
app.use('/api/coupons', couponRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/alerts', alertRoutes)
app.use('/api/thirukural', thirukuralRoutes)
app.use('/api/practice', practiceRoutes)
app.use('/api/guest', guestRoutes)
app.use('/api/materials', materialRoutes)
app.use('/api/ca-magazine', caMagazineRoutes)
app.use('/api/ca-questions', caQuestionsRoutes)
app.use('/api/ca-telegram', caTelegramRoutes)
app.use('/api/ca-whatsapp', caWhatsappRoutes)
app.use('/api/credits', creditRoutes)
// Telecaller lead desk (/crm). Audited like the admin consoles: every lead read
// exposes a student's phone/email, so the trail has to exist.
app.use('/api/crm', auditAdmin, crmRoutes)
app.use('/api/app', appRoutes)
app.use('/api/client-errors', clientErrorRoutes)

// 404 for unknown API routes.
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

// Central error handler.
app.use(
  (
    err: Error,
    req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    // eslint-disable-next-line no-console
    console.error('[api error]', err)
    // Honour an explicit status on the error (e.g. a 4xx thrown by a handler);
    // default to 500. For a genuine 5xx we still hide internals behind a generic
    // message, but a 4xx may carry a client-safe message.
    const raw = (err as { status?: unknown; statusCode?: unknown }).status ??
      (err as { statusCode?: unknown }).statusCode
    const status = typeof raw === 'number' && raw >= 400 && raw <= 599 ? raw : 500
    const message = status >= 500 ? 'Internal server error' : (err.message || 'Request error')
    if (status >= 500) {
      // Immediate ping on the FIRST crash of a given route+error, not just once
      // recordServerError's 25-in-5-minutes spike threshold trips — a genuine
      // unhandled exception is worth knowing about right away.
      const path = req.originalUrl.split('?')[0]
      raise(
        'unhandled_exception',
        `${path}:${err.name || 'Error'}`,
        `Unhandled exception on ${req.method} ${path}: ${err.name || 'Error'}: ${err.message || '(no message)'}`,
        { path, method: req.method }
      )
    }
    res.status(status).json({ error: message })
  }
)

app.listen(config.port, () => {
  // eslint-disable-next-line no-console
  console.log(`TNPSC Mentors API listening on http://localhost:${config.port}`)
  // Enforces the retention the Privacy Policy states (90 days for technical and
  // security logs, 400 for the admin trail). Without this the table only grows.
  startAuditRetention()
  // Recovers a monthly CA magazine that the VPS pipeline pushed to storage/
  // questions but failed to insert into ca_magazine, and auto-publishes it —
  // see lib/caMonthlyAutoPublish.ts for why this doesn't wait on a superadmin.
  startCaMonthlyAutoPublish()
  if (!securityAlertsEnabled) {
    // eslint-disable-next-line no-console
    console.warn(
      '[security] SECURITY_ALERT_CHAT_ID is not set — breach detectors will write ' +
        'to audit_log but nobody will be paged. See docs/BREACH_RESPONSE.md.'
    )
  }
})
