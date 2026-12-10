import type { NextConfig } from 'next'
import { withPostHogConfig } from '@posthog/nextjs-config'
import { withSentryConfig } from '@sentry/nextjs/config'

const nextConfig: NextConfig = {
    env: {
        // Sentry's DSN is a public client key. Map the server-side deployment
        // variables into Next's explicitly public names at build time.
        NEXT_PUBLIC_SENTRY_DSN: process.env.SENTRY_DSN ?? '',
        NEXT_PUBLIC_SENTRY_ENVIRONMENT:
            process.env.SENTRY_ENVIRONMENT ??
            process.env.NEXT_PUBLIC_PEDILO_ENV ??
            process.env.PEDILO_ENV ??
            (process.env.NODE_ENV === 'development' ? 'local' : ''),
        NEXT_PUBLIC_PEDILO_ENV:
            process.env.NEXT_PUBLIC_PEDILO_ENV ??
            process.env.PEDILO_ENV ??
            (process.env.NODE_ENV === 'development' ? 'local' : ''),
        NEXT_PUBLIC_BACKEND_URL:
            process.env.NEXT_PUBLIC_BACKEND_URL ?? process.env.BACKEND_URL ?? '',
        // PostHog's browser SDK needs public values. Keep the Vercel-facing
        // variables short while exposing them under Next's client-safe names.
        NEXT_PUBLIC_POSTHOG_KEY:
            process.env.POSTHOG_KEY ?? process.env.NEXT_PUBLIC_POSTHOG_KEY ?? '',
        NEXT_PUBLIC_POSTHOG_HOST:
            process.env.POSTHOG_HOST ?? process.env.NEXT_PUBLIC_POSTHOG_HOST ?? '',
    },
    outputFileTracingIncludes: {
        '/*': ['./docs/legal/**/*'],
    },
    webpack(config, { dev }) {
        // En desarrollo el watcher vigila la raíz del proyecto: las capturas y videos que Cypress
        // escribe mientras corre la app disparaban un hot reload que reiniciaba el estado de la
        // página a mitad de la prueba. Se ignoran junto con lo que Next ya ignora.
        if (dev)
            config.watchOptions = {
                ...config.watchOptions,
                ignored:
                    /[\\/](?:\.git|\.next|node_modules|cypress[\\/](?:screenshots|videos|downloads))(?:[\\/]|$)/,
            }
        return config
    },
    async headers() {
        return [
            {
                // Service worker de la comanda sin internet: el navegador siempre revisa si hay
                // una versión nueva.
                source: '/sw.js',
                headers: [
                    { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
                    { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
                ],
            },
            {
                // Link privado de la tarjeta de lealtad: no se indexa, no se guarda en cachés
                // y no se filtra a otros sitios por Referer.
                source: '/tarjeta/:token',
                headers: [
                    { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
                    { key: 'Cache-Control', value: 'no-store' },
                    { key: 'Referrer-Policy', value: 'no-referrer' },
                ],
            },
            {
                // Página de la mesa (QR impreso): mismo trato que la tarjeta de lealtad.
                source: '/mesa/:token',
                headers: [
                    { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
                    { key: 'Cache-Control', value: 'no-store' },
                    { key: 'Referrer-Policy', value: 'no-referrer' },
                ],
            },
        ]
    },
}

const sentryConfig = withSentryConfig(nextConfig, {
    org: 'pedilo-70',
    project: 'pedilo-frontend',
    silent: !process.env.CI,
    widenClientFileUpload: true,
    sourcemaps: {
        deleteSourcemapsAfterUpload: true,
    },
})

export default withPostHogConfig(sentryConfig, {
    personalApiKey: process.env.POSTHOG_API_KEY ?? '',
    projectId: process.env.POSTHOG_PROJECT_ID,
    host: process.env.POSTHOG_HOST,
    sourcemaps: {
        enabled: Boolean(
            process.env.POSTHOG_API_KEY?.startsWith('phx_') && process.env.POSTHOG_PROJECT_ID,
        ),
        deleteAfterUpload: true,
    },
})
