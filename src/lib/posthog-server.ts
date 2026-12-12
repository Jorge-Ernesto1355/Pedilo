import { PostHog } from 'posthog-node'
import { serverPostHogConfig } from './posthogConfig'

// Apagado en local (ver posthogConfig.ts): getPostHogClient() devuelve undefined.
const posthogConfig = serverPostHogConfig()

const posthogClient: PostHog | undefined = posthogConfig
    ? new PostHog(posthogConfig.key, {
          host: posthogConfig.host,
          flushAt: 1,
          flushInterval: 0,
          enableExceptionAutocapture: true,
      })
    : undefined

export function getPostHogClient() {
    return posthogClient
}
