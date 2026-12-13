'use client'

import { motion, useReducedMotion } from 'motion/react'
import { CloudOff, RefreshCw } from 'lucide-react'
import { ErrorScene, type ErrorSceneName } from '@/app/components/service-error/ErrorScenes'
import { useAutoRecovery } from '@/src/lib/retry/useAutoRecovery'
import { AutoRetryStatus } from '@/app/components/service-error/AutoRetryStatus'

/**
 * Un submódulo (tarjeta) que no logró cargar, después de sus reintentos automáticos. Cuenta lo
 * que pasó con la escena animada de su sección, sigue intentando solo en segundo plano y deja
 * reintentar a mano. Las demás tarjetas no se enteran.
 */
export function DashboardCardError({
    title,
    description = 'No pudimos cargar este dato.',
    onRetry,
    isRetrying = false,
    scene = 'generic',
    compact = false,
}: {
    title: string
    description?: string
    /** Puede devolver la promesa del reintento (p. ej. `query.refetch()`). */
    onRetry?: () => unknown
    isRetrying?: boolean
    /** Escena de la sección: ventas, resumen, pedidos… */
    scene?: ErrorSceneName
    /** Dentro de otra tarjeta: sin escena, misma recuperación automática. */
    compact?: boolean
}) {
    const reducedMotion = useReducedMotion()
    const recovery = useAutoRecovery(onRetry)
    const busy = recovery.retrying || isRetrying

    const actions = onRetry ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2.5">
            <button
                type="button"
                onClick={recovery.retryNow}
                disabled={busy}
                aria-busy={busy}
                data-cy="dashboard-card-error-retry"
                className={`inline-flex items-center gap-2 rounded-xl bg-[#1E40AF] font-bold text-white transition hover:bg-[#17358F] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 disabled:cursor-wait disabled:opacity-80 ${compact ? 'min-h-9 px-3 text-xs' : 'min-h-10 px-3.5 text-sm'}`}
            >
                <RefreshCw
                    className={`size-4 ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`}
                    aria-hidden="true"
                />
                {busy ? 'Reintentando…' : 'Reintentar ahora'}
            </button>
            <AutoRetryStatus
                secondsLeft={recovery.secondsLeft}
                totalSeconds={recovery.totalSeconds}
                retrying={busy}
            />
        </div>
    ) : null

    if (compact)
        return (
            <motion.div
                role="alert"
                data-cy="dashboard-card-error"
                initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                className="flex items-start gap-3 rounded-xl border border-[#DCE5F3] bg-[#F8FAFE] p-3.5"
            >
                <span className="relative mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-white text-[#2451C5] shadow-[0_3px_8px_rgb(36_81_197_/_0.08)]">
                    <CloudOff className="size-4" aria-hidden="true" />
                    <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-white bg-[#C46A11] motion-safe:animate-pulse" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#10224A]">{title}</p>
                    <p className="mt-0.5 text-xs leading-5 text-[#65738A]">{description}</p>
                    {actions}
                </div>
            </motion.div>
        )

    return (
        <motion.div
            role="alert"
            data-cy="dashboard-card-error"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            className="mt-5 overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white"
        >
            <div className="grid place-items-center bg-[#F5F8FC] px-4 pb-1 pt-4">
                <ErrorScene scene={scene} retrying={busy} className="w-full max-w-[230px]" />
            </div>
            <div className="border-t border-[#E8EEF6] px-4 pb-4 pt-3.5">
                <p className="font-display text-[17px] leading-6 tracking-[-.02em] text-[#10224A]">
                    {title}
                </p>
                <p className="mt-1 text-sm leading-5 text-[#65738A]">{description}</p>
                {actions}
            </div>
        </motion.div>
    )
}
