'use client'

import { useCallback, useEffect, useRef } from 'react'
import { isInteractiveTarget, isPlainEnter, isPlainSpace } from '../keyboard'
import { KITCHEN_STAGE_LABEL, type KitchenAction } from './kitchenRules'

// Enter (o la barra espaciadora) ejecuta el primer movimiento de la cola; la barra inferior
// muestra qué hará cada pulsación antes de hacerla. Los botones de cada tarjeta siguen siendo la alternativa.

/** Dos Enter más juntos que esto se toman como una pulsación accidental doble. */
export const ENTER_COOLDOWN_MS = 300
/** Un pedido movido con Enter no vuelve a tomarse mientras su cambio se confirma. */
const RECENTLY_MOVED_MS = 1_500

export function shouldHandleAdvanceKey(event: KeyboardEvent) {
    // Mantener presionada la tecla no avanza varios pedidos.
    if (!isPlainEnter(event) && !isPlainSpace(event)) return false
    if (isInteractiveTarget(event.target)) return false
    // Con un modal abierto (detalle, edición, nueva orden) el teclado es de ese modal.
    if (document.querySelector('[aria-modal="true"]')) return false
    return true
}

/**
 * Devuelve `runNext`, que ejecuta el primer movimiento disponible (lo mismo que Enter).
 * Toma siempre la cola más reciente; un pedido recién movido se salta aunque la cola aún no
 * lo refleje, así dos Enter seguidos mueven dos pedidos distintos.
 */
export function useEnterToAdvance(
    queue: KitchenAction[],
    onRun: (action: KitchenAction) => void,
    enabled = true,
) {
    const latest = useRef({ queue, onRun })
    useEffect(() => {
        latest.current = { queue, onRun }
    })
    const recentlyMoved = useRef(new Map<string, number>())
    const lastRunAt = useRef(-Infinity)

    const runNext = useCallback(() => {
        const now = Date.now()
        if (now - lastRunAt.current < ENTER_COOLDOWN_MS) return null
        for (const [orderId, at] of recentlyMoved.current)
            if (now - at > RECENTLY_MOVED_MS) recentlyMoved.current.delete(orderId)
        const action = latest.current.queue.find(
            (item) => !recentlyMoved.current.has(item.order.id),
        )
        if (!action) return null
        lastRunAt.current = now
        recentlyMoved.current.set(action.order.id, now)
        latest.current.onRun(action)
        return action
    }, [])

    useEffect(() => {
        if (!enabled) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (!shouldHandleAdvanceKey(event)) return
            // Sin esto la barra espaciadora además desplazaría la página.
            event.preventDefault()
            runNext()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [enabled, runNext])

    return runNext
}

export function orderLabel(action: KitchenAction) {
    const number = action.order.orderNumber
    return `#${number > 0 ? String(number).padStart(3, '0') : '…'}`
}

export function describeAction(action: KitchenAction) {
    return `${orderLabel(action)} · ${KITCHEN_STAGE_LABEL[action.from]} → ${KITCHEN_STAGE_LABEL[action.to]}`
}

/** Cuántas acciones caben según el ancho (la primera siempre). */
const VISIBILITY = ['flex', 'hidden sm:flex', 'hidden lg:flex', 'hidden xl:flex']

export function KitchenNextActions({
    queue,
    onRunNext,
    announcement,
    paused = false,
}: {
    queue: KitchenAction[]
    onRunNext: () => void
    /** Último movimiento hecho con Enter, para lectores de pantalla. */
    announcement: string
    /** Sin conexión: los movimientos esperan a que vuelva. */
    paused?: boolean
}) {
    const barRef = useRef<HTMLDivElement>(null)

    // Los avisos flotantes (mesas) se apoyan sobre la barra en lugar de taparla.
    useEffect(() => {
        const bar = barRef.current
        if (!bar) return
        const root = document.documentElement
        const update = () =>
            root.style.setProperty('--kitchen-bar-h', `${Math.ceil(bar.offsetHeight) + 12}px`)
        update()
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
        observer?.observe(bar)
        return () => {
            observer?.disconnect()
            root.style.removeProperty('--kitchen-bar-h')
        }
    }, [])

    const visible = queue.slice(0, VISIBILITY.length)
    const hidden = queue.length - visible.length

    return (
        <div
            ref={barRef}
            data-cy="kitchen-next-actions"
            className="sticky bottom-[var(--mobile-nav-h)] z-20 -mx-3 shrink-0 border-t border-[#DCE5F3] bg-white px-3 py-1 sm:-mx-5 sm:px-5 lg:static lg:mx-0 lg:rounded-xl lg:border lg:px-2"
        >
            <div className="flex min-h-9 items-center gap-2 lg:min-h-8">
                <p className="hidden shrink-0 pl-1 text-[10px] font-extrabold uppercase tracking-[.14em] text-[#8996A9] md:block">
                    Próximos
                    <span className="ml-1.5 font-semibold normal-case tracking-normal">
                        · Enter o Espacio
                    </span>
                </p>
                {paused ? (
                    <p className="text-xs font-semibold text-[#65738A]">
                        Movimientos en pausa hasta que vuelva la conexión
                    </p>
                ) : queue.length === 0 ? (
                    <p className="text-xs font-semibold text-[#8996A9]">
                        Sin movimientos pendientes
                    </p>
                ) : (
                    <ol
                        aria-label="Próximos movimientos con Enter o Espacio"
                        className="flex min-w-0 flex-1 items-center gap-1"
                    >
                        {visible.map((action, index) => (
                            <li
                                key={action.order.id}
                                data-cy="kitchen-next-action"
                                className={`min-w-0 ${index === 0 ? 'shrink-0' : 'shrink'} ${VISIBILITY[index]}`}
                            >
                                {index === 0 ? (
                                    <button
                                        type="button"
                                        onClick={onRunNext}
                                        aria-label={`Siguiente movimiento: ${describeAction(action)}`}
                                        className="flex min-h-9 items-center gap-2 rounded-lg bg-[#12234A] py-1 pl-1 pr-2.5 text-xs font-bold text-white transition hover:bg-[#0B1733] focus:outline-none focus-visible:ring-4 focus-visible:ring-[#12234A]/25 lg:min-h-7"
                                    >
                                        <Key label="Enter" strong />
                                        <ActionText action={action} />
                                    </button>
                                ) : (
                                    <span className="flex min-h-9 min-w-0 items-center gap-1.5 px-1.5 text-xs font-semibold text-[#65738A] lg:min-h-7">
                                        <Key label={`Enter ×${index + 1}`} />
                                        <ActionText action={action} />
                                    </span>
                                )}
                            </li>
                        ))}
                        {hidden > 0 && (
                            <li className="shrink-0 px-1 text-xs font-bold text-[#8996A9]">
                                +{hidden}
                            </li>
                        )}
                    </ol>
                )}
            </div>
            <p aria-live="polite" className="sr-only">
                {announcement}
            </p>
        </div>
    )
}

function Key({ label, strong = false }: { label: string; strong?: boolean }) {
    return (
        <kbd
            className={`shrink-0 rounded border px-1 py-px font-sans text-[10px] font-extrabold uppercase leading-4 tracking-[.04em] ${strong ? 'border-white/30 bg-white text-[#12234A]' : 'border-[#D7E1EF] bg-[#F5F8FC] text-[#53647D]'}`}
        >
            {label}
        </kbd>
    )
}

function ActionText({ action }: { action: KitchenAction }) {
    return (
        <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
            <span className="tabular-nums">{orderLabel(action)}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{KITCHEN_STAGE_LABEL[action.from]}</span>
            <span className="shrink-0">→</span>
            <span className="truncate">{KITCHEN_STAGE_LABEL[action.to]}</span>
        </span>
    )
}
