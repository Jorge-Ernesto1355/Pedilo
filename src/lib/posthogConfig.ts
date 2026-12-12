/**
 * Decide si PostHog se activa. En local (PEDILO_ENV=local, o `next dev` sin PEDILO_ENV) queda
 * apagado aunque existan las variables: no se mandan eventos ni errores del desarrollo y no hace
 * falta configurar nada. En los demás entornos sigue igual: si falta la clave o el host, fuera de
 * producción se avisa con un error para no perder eventos sin darse cuenta.
 */

export type PostHogConfig = { key: string; host: string }

type PostHogInputs = {
    key: string | undefined
    host: string | undefined
    /** PEDILO_ENV ya resuelto (local, development, production) o vacío. */
    environment: string | undefined
    nodeEnv: string | undefined
}

function missing(variableName: string, nodeEnv: string | undefined): null {
    if (nodeEnv !== 'production') {
        throw new Error(
            `${variableName} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${variableName} is configured`,
        )
    }
    return null
}

export function resolvePostHogConfig({
    key,
    host,
    environment,
    nodeEnv,
}: PostHogInputs): PostHogConfig | null {
    if (environment === 'local') return null
    if (!key) return missing('POSTHOG_KEY', nodeEnv)
    if (!host) return missing('POSTHOG_HOST', nodeEnv)
    return { key, host }
}

/** Entorno de Pedilo en el servidor, con la misma regla que lib/auth/config.ts. */
function serverEnvironment() {
    return (
        process.env.NEXT_PUBLIC_PEDILO_ENV ||
        process.env.PEDILO_ENV ||
        (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test' ? 'local' : '')
    )
}

/** Configuración para el servidor (instrumentation y posthog-node). */
export function serverPostHogConfig() {
    return resolvePostHogConfig({
        key: process.env.POSTHOG_KEY ?? process.env.NEXT_PUBLIC_POSTHOG_KEY,
        host: process.env.POSTHOG_HOST ?? process.env.NEXT_PUBLIC_POSTHOG_HOST,
        environment: serverEnvironment(),
        nodeEnv: process.env.NODE_ENV,
    })
}

/**
 * Configuración para el navegador. Las variables se escriben completas (`process.env.NEXT_…`)
 * para que Next las sustituya en el bundle; next.config.ts pone NEXT_PUBLIC_PEDILO_ENV en
 * `local` con `next dev`.
 */
export function clientPostHogConfig() {
    return resolvePostHogConfig({
        key: process.env.NEXT_PUBLIC_POSTHOG_KEY,
        host: process.env.NEXT_PUBLIC_POSTHOG_HOST,
        environment: process.env.NEXT_PUBLIC_PEDILO_ENV,
        nodeEnv: process.env.NODE_ENV,
    })
}
