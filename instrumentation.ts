import * as Sentry from '@sentry/nextjs'
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http'
import type { Instrumentation } from 'next'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs'
import { serverPostHogConfig } from './src/lib/posthogConfig'

// Apagado en local (ver src/lib/posthogConfig.ts).
const posthogConfig = serverPostHogConfig()

export let posthogLoggerProvider: LoggerProvider | undefined

if (posthogConfig) {
    posthogLoggerProvider = new LoggerProvider({
        resource: resourceFromAttributes({ 'service.name': 'pedilo-nextjs' }),
        processors: [
            new BatchLogRecordProcessor({
                exporter: new OTLPLogExporter({
                    url: new URL('/i/v1/logs', posthogConfig.host).toString(),
                    headers: {
                        Authorization: `Bearer ${posthogConfig.key}`,
                        'Content-Type': 'application/json',
                    },
                }),
            }),
        ],
    })
}

export async function register() {
    if (process.env.NEXT_RUNTIME === 'nodejs') {
        await import('./sentry.server.config')
    }

    if (process.env.NEXT_RUNTIME === 'edge') {
        await import('./sentry.edge.config')
    }
}

export const onRequestError: Instrumentation.onRequestError = async (...args) => {
    Sentry.captureRequestError(...args)

    if (process.env.NEXT_RUNTIME === 'nodejs') {
        const { getPostHogClient } = await import('./src/lib/posthog-server')
        const posthog = getPostHogClient()

        if (posthog) {
            posthog.captureException(args[0])
            await posthog.flush()
        }
    }
}
