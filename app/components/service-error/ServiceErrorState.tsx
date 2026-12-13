'use client'

import { RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useAutoRecovery } from '@/src/lib/retry/useAutoRecovery'
import { AutoRetryStatus } from './AutoRetryStatus'
import { ErrorScene } from './ErrorScenes'
import { errorScreen, type ErrorScreenContent } from './errorScreens'

/**
 * Una sección que no logró cargar: su escena animada a un lado y, al otro, qué pasó y cómo
 * seguir. `screen` trae la escena y el texto de la sección; `title`/`description` lo afinan
 * cuando la página sabe algo más (sin conexión, un mensaje del servidor…).
 */
export function ServiceErrorState({
    screen,
    title,
    description,
    onRetry,
    secondaryAction,
    headingLevel = 'h2',
    className = '',
    autoRetry = false,
}: {
    /** Id de la pantalla (`orders`, `overview`…) o su contenido completo. */
    screen: string | ErrorScreenContent
    title?: string
    description?: ReactNode
    onRetry?: () => unknown
    /** Un segundo camino, p. ej. «Ir al inicio» en la pantalla completa. */
    secondaryAction?: ReactNode
    headingLevel?: 'h1' | 'h2'
    className?: string
    /** Sigue intentando solo en segundo plano (15 s, 30 s, cada minuto) y lo muestra. */
    autoRetry?: boolean
}) {
    const content = typeof screen === 'string' ? errorScreen(screen) : screen
    const [manualRetrying, setManualRetrying] = useState(false)
    const recovery = useAutoRecovery(autoRetry ? onRetry : undefined)
    const retrying = manualRetrying || recovery.retrying
    const Heading = headingLevel

    async function retry() {
        if (!onRetry || retrying) return
        if (autoRetry) return recovery.retryNow()
        setManualRetrying(true)
        try {
            await onRetry()
        } finally {
            setManualRetrying(false)
        }
    }

    return (
        <section
            role="alert"
            data-cy="service-error"
            data-error-screen={content.id}
            className={`@container overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_26px_70px_-48px_rgba(19,49,117,.42)] ${className}`}
        >
            <div className="grid items-stretch @2xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
                <div className="grid place-items-center border-b border-[#E8EEF6] bg-[#F5F8FC] px-6 pb-4 pt-7 @2xl:border-b-0 @2xl:border-r @2xl:px-8 @2xl:py-10">
                    <ErrorScene
                        scene={content.scene}
                        icon={content.icon}
                        retrying={retrying}
                        className="w-full max-w-[340px]"
                    />
                </div>
                <div className="flex flex-col justify-center px-6 py-7 text-center @md:px-9 @2xl:py-10 @2xl:text-left">
                    <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                        {content.label}
                    </p>
                    <Heading className="mt-2 font-display text-[clamp(1.5rem,3.2vw,2rem)] leading-[1.1] tracking-[-.045em] text-[#10224A] [text-wrap:balance]">
                        {title ?? content.title}
                    </Heading>
                    <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#65738A] @2xl:mx-0">
                        {description ?? content.description}
                    </p>
                    {(onRetry || secondaryAction) && (
                        <div className="mt-6 flex flex-col gap-2 @md:flex-row @md:justify-center @2xl:justify-start">
                            {onRetry && (
                                <button
                                    type="button"
                                    onClick={() => void retry()}
                                    disabled={retrying}
                                    aria-busy={retrying}
                                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white shadow-[0_10px_22px_-14px_rgba(30,64,175,.9)] transition hover:bg-[#17358F] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20 disabled:cursor-wait disabled:opacity-80"
                                >
                                    <RefreshCw
                                        className={`size-4 ${retrying ? 'animate-spin motion-reduce:animate-none' : ''}`}
                                        aria-hidden="true"
                                    />
                                    {retrying ? 'Reintentando…' : 'Intentar de nuevo'}
                                </button>
                            )}
                            {secondaryAction}
                        </div>
                    )}
                    {autoRetry && onRetry ? (
                        <div className="mt-3 flex justify-center @2xl:justify-start">
                            <AutoRetryStatus
                                secondsLeft={recovery.secondsLeft}
                                totalSeconds={recovery.totalSeconds}
                                retrying={retrying}
                            />
                        </div>
                    ) : null}
                </div>
            </div>
        </section>
    )
}
