'use client'

/**
 * «Nuevo intento en 12 s» con un anillo que se vacía: deja claro que Pedilo sigue intentando
 * solo y que no hace falta picarle a nada.
 */
export function AutoRetryStatus({
    secondsLeft,
    totalSeconds,
    retrying,
}: {
    secondsLeft: number | null
    totalSeconds: number
    retrying: boolean
}) {
    if (!retrying && secondsLeft === null) return null
    const radius = 7
    const circumference = 2 * Math.PI * radius
    const progress =
        retrying || secondsLeft === null || totalSeconds <= 0
            ? 1
            : Math.min(1, Math.max(0, secondsLeft / totalSeconds))

    return (
        <p
            data-cy="auto-retry-status"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#65738A]"
        >
            <svg viewBox="0 0 18 18" className="size-[18px] -rotate-90" aria-hidden="true">
                <circle cx="9" cy="9" r={radius} fill="none" stroke="#E3EAF5" strokeWidth="2.5" />
                <circle
                    cx="9"
                    cy="9"
                    r={radius}
                    fill="none"
                    stroke="#2451C5"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={circumference * (1 - progress)}
                    className={`transition-[stroke-dashoffset] duration-1000 ease-linear ${retrying ? 'origin-center animate-spin motion-reduce:animate-none [stroke-dasharray:14_100]' : ''}`}
                />
            </svg>
            {/* Solo se anuncia al cambiar de estado, no cada segundo. */}
            <span aria-hidden="true">
                {retrying ? 'Intentando conectar…' : `Nuevo intento automático en ${secondsLeft} s`}
            </span>
            <span className="sr-only" aria-live="polite">
                {retrying ? 'Intentando conectar de nuevo' : 'Pedilo lo volverá a intentar solo'}
            </span>
        </p>
    )
}
