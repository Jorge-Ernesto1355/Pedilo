import * as Sentry from '@sentry/nextjs'
import posthog from 'posthog-js'
import { clientPostHogConfig } from './src/lib/posthogConfig'

Sentry.init({
    // Next.js only exposes NEXT_PUBLIC_* variables to the browser bundle.
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    environment:
        process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ??
        process.env.NEXT_PUBLIC_PEDILO_ENV ??
        process.env.NODE_ENV,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
})

// Apagado en local (ver src/lib/posthogConfig.ts).
const posthogConfig = clientPostHogConfig()

if (posthogConfig) {
    posthog.init(posthogConfig.key, {
        api_host: posthogConfig.host,
        defaults: '2026-01-30',
        capture_exceptions: true,
        debug: process.env.NODE_ENV === 'development',
    })
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart
