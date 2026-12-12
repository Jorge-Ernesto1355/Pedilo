'use client'

import { useCallback, useEffect, useId, useRef, useState, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import {
    EnterScene,
    MoveScene,
    ProductsScene,
    ReorderScene,
    SwitchScene,
} from './ComandaTourScenes'
import { useComandaTour } from './useComandaTour'

type Step = { id: string; title: string; body: string; Scene: ComponentType }

// Los textos describen lo que hace hoy la Comanda (KitchenBoard, kitchenRules, KitchenNextActions,
// NewRestaurantOrderDrawer y el selector Cocina/Historial de la página de pedidos).
export const COMANDA_TOUR_STEPS: Step[] = [
    {
        id: 'move',
        title: 'Cambia el estado arrastrando',
        body: 'Arrastra un pedido a la siguiente columna para cambiar su estado: de Entrando a Preparando y de ahí a Listos. Avanza o regresa una columna a la vez.',
        Scene: MoveScene,
    },
    {
        id: 'reorder',
        title: 'Ordena tus prioridades',
        body: 'Arrastra un pedido hacia arriba o hacia abajo dentro de su columna para cambiar su lugar. Ese orden se guarda en este dispositivo.',
        Scene: ReorderScene,
    },
    {
        id: 'enter',
        title: 'Avanza con Enter',
        body: 'También puedes presionar Enter y el pedido avanza. Se mueve el primero de «Próximos», la barra de abajo del tablero, que te dice cuál será.',
        Scene: EnterScene,
    },
    {
        id: 'products',
        title: 'Tu menú, listo para tomar pedidos',
        body: 'En «Nueva orden» aparecen los productos de tu menú público. Toca «Agregar» y el producto pasa a la orden.',
        Scene: ProductsScene,
    },
    {
        id: 'switch',
        title: 'Cocina e historial',
        body: 'Cambia entre la comanda activa y el historial de pedidos con el selector «Cocina / Historial», arriba del tablero.',
        Scene: SwitchScene,
    },
]

const FOCUSABLE =
    'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * Recorrido de la Comanda: se abre sobre el tablero la primera vez (por usuario, guardado en la
 * base de datos) y explica cómo usarla con escenas de ejemplo. El tablero sigue recibiendo
 * pedidos detrás; Enter no los mueve mientras el recorrido está abierto, porque la Comanda
 * ignora el teclado con cualquier diálogo modal abierto.
 */
export function ComandaTour() {
    const { open, finish } = useComandaTour()
    if (!open || typeof document === 'undefined') return null
    const root = document.querySelector('.has-mobile-nav') ?? document.body
    return createPortal(<ComandaTourDialog onFinish={finish} />, root)
}

export function ComandaTourDialog({ onFinish }: { onFinish: () => void }) {
    const [index, setIndex] = useState(0)
    const [direction, setDirection] = useState(1)
    const reduceMotion = Boolean(useReducedMotion())
    const dialogRef = useRef<HTMLDivElement>(null)
    const primaryRef = useRef<HTMLButtonElement>(null)
    const titleId = useId()
    const bodyId = useId()
    const step = COMANDA_TOUR_STEPS[index]
    const isFirst = index === 0
    const isLast = index === COMANDA_TOUR_STEPS.length - 1
    const total = COMANDA_TOUR_STEPS.length

    const go = useCallback(
        (delta: 1 | -1) => {
            if (delta === 1 && isLast) return onFinish()
            const next = Math.min(Math.max(index + delta, 0), total - 1)
            if (next === index) return
            setDirection(delta)
            setIndex(next)
        },
        [index, isLast, onFinish, total],
    )

    // Foco al abrir y al cambiar de paso; al cerrar vuelve a donde estaba.
    useEffect(() => {
        const previous = document.activeElement as HTMLElement | null
        return () => previous?.focus?.({ preventScroll: true })
    }, [])
    useEffect(() => {
        primaryRef.current?.focus({ preventScroll: true })
    }, [index])

    useEffect(() => {
        const body = document.body
        const previousOverflow = body.style.overflow
        body.style.overflow = 'hidden'
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                event.preventDefault()
                onFinish()
                return
            }
            if (event.key !== 'Tab') return
            const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE)
            if (!focusable?.length) return
            const first = focusable[0]
            const last = focusable[focusable.length - 1]
            const inside = dialogRef.current?.contains(document.activeElement)
            if (event.shiftKey && (document.activeElement === first || !inside)) {
                event.preventDefault()
                last.focus()
            } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
                event.preventDefault()
                first.focus()
            }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => {
            body.style.overflow = previousOverflow
            document.removeEventListener('keydown', onKeyDown)
        }
    }, [onFinish])

    const Scene = step.Scene
    const slide = reduceMotion ? 0 : 28

    return (
        <motion.div
            className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-[#0B1730]/45 p-3 pb-[calc(var(--mobile-nav-h)+0.75rem)] sm:p-6"
            role="presentation"
            data-cy="comanda-tour-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
        >
            <motion.div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={bodyId}
                data-comanda-tour
                data-cy="comanda-tour"
                className="my-auto w-full max-w-[460px] rounded-[24px] border border-[#DCE5F3] bg-white shadow-[0_28px_90px_-34px_rgba(13,36,87,.45)]"
                initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
            >
                <div className="flex items-center justify-between gap-3 px-4 pt-3.5 sm:px-6 sm:pt-4">
                    <p className="text-[11px] font-extrabold uppercase tracking-[.16em] text-[#2451C5]">
                        Cómo usar la comanda
                    </p>
                    <div className="flex items-center gap-1">
                        <button
                            type="button"
                            onClick={onFinish}
                            data-cy="comanda-tour-skip-all"
                            data-tooltip="off"
                            className="h-9 rounded-lg px-2.5 text-sm font-semibold text-[#53647D] transition-colors hover:bg-[#F0F4FA] hover:text-[#12234A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                        >
                            Saltar todo
                        </button>
                        <button
                            type="button"
                            onClick={onFinish}
                            aria-label="Cerrar recorrido"
                            data-cy="comanda-tour-close"
                            data-tooltip="off"
                            className="grid size-9 place-items-center rounded-lg text-[#65738A] transition-colors hover:bg-[#F0F4FA] hover:text-[#12234A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                        >
                            <X className="size-4" />
                        </button>
                    </div>
                </div>

                <div className="overflow-hidden px-4 pt-2 sm:px-6">
                    <AnimatePresence mode="wait" initial={false} custom={direction}>
                        <motion.div
                            key={step.id}
                            data-cy="comanda-tour-step"
                            data-step={step.id}
                            initial={{ opacity: 0, x: direction * slide }}
                            animate={{ opacity: 1, x: 0 }}
                            exit={{ opacity: 0, x: direction * -slide }}
                            transition={{
                                duration: reduceMotion ? 0.12 : 0.22,
                                ease: [0.22, 1, 0.36, 1],
                            }}
                        >
                            <Scene />
                            <p
                                className="mt-4 text-[11px] font-bold uppercase tracking-[.14em] text-[#8996A9]"
                                data-cy="comanda-tour-progress"
                            >
                                {index + 1} de {total}
                            </p>
                            <h2
                                id={titleId}
                                className="mt-1 font-display text-xl font-bold tracking-[-.035em] text-[#12234A]"
                            >
                                {step.title}
                            </h2>
                            <p
                                id={bodyId}
                                className="mt-1.5 min-h-[4.5rem] text-sm leading-6 text-[#4D5D78]"
                            >
                                {step.body}
                            </p>
                        </motion.div>
                    </AnimatePresence>
                </div>

                <div
                    className="mt-3 flex gap-1 px-4 sm:px-6"
                    role="progressbar"
                    aria-label="Avance del recorrido"
                    aria-valuemin={1}
                    aria-valuemax={total}
                    aria-valuenow={index + 1}
                    aria-valuetext={`Paso ${index + 1} de ${total}`}
                >
                    {COMANDA_TOUR_STEPS.map((item, position) => (
                        <span
                            key={item.id}
                            className="h-1 flex-1 overflow-hidden rounded-full bg-[#E3EAF4]"
                        >
                            <motion.span
                                className="block h-full rounded-full bg-[#1E40AF]"
                                initial={false}
                                animate={{ width: position <= index ? '100%' : '0%' }}
                                transition={
                                    reduceMotion
                                        ? { duration: 0 }
                                        : { duration: 0.4, ease: [0.22, 1, 0.36, 1] }
                                }
                            />
                        </span>
                    ))}
                </div>

                <div className="flex items-center gap-2 px-4 pb-4 pt-4 sm:px-6 sm:pb-5">
                    <button
                        type="button"
                        onClick={() => go(-1)}
                        disabled={isFirst}
                        data-cy="comanda-tour-back"
                        data-tooltip="off"
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#C9D7EA] px-3 text-sm font-semibold text-[#243556] transition-colors hover:bg-[#F5F8FC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                        <ArrowLeft aria-hidden="true" className="size-4" />
                        Atrás
                    </button>
                    <span className="flex-1" />
                    {!isLast && (
                        <button
                            type="button"
                            onClick={() => go(1)}
                            data-cy="comanda-tour-skip-step"
                            data-tooltip="off"
                            className="h-10 rounded-xl px-2.5 text-sm font-semibold text-[#53647D] transition-colors hover:bg-[#F0F4FA] hover:text-[#12234A] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                        >
                            Saltar paso
                        </button>
                    )}
                    <button
                        ref={primaryRef}
                        type="button"
                        onClick={() => go(1)}
                        data-cy="comanda-tour-next"
                        data-tooltip="off"
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1E40AF] px-4 text-sm font-bold text-white shadow-[0_10px_22px_rgb(30_64_175_/_0.2)] transition-colors hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/25"
                    >
                        {isLast ? 'Empezar' : 'Siguiente'}
                        {!isLast && <ArrowRight aria-hidden="true" className="size-4" />}
                    </button>
                </div>
            </motion.div>
        </motion.div>
    )
}
