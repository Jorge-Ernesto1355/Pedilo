'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import {
    animate,
    AnimatePresence,
    motion,
    useIsPresent,
    useMotionValue,
    useSpring,
    useTransform,
    useVelocity,
    type MotionValue,
} from 'motion/react'
import { ArrowRight, Ban } from 'lucide-react'
import { KITCHEN_STAGE_LABEL, type KitchenColumn } from './kitchenRules'
import { settleSpring } from './useKitchenDrag'

// Piezas visuales del arrastre: la tarjeta flotante, el hueco de destino y el "vuelo" de una
// tarjeta que cambia de columna sin arrastrarla (botón o Deshacer).

/** Sombra en reposo → levantada. Misma estructura para que se pueda interpolar. */
const RESTING_SHADOW = '0 1px 2px 0 rgba(18,35,74,0.06), 0 0 0 0 rgba(18,35,74,0)'
const LIFTED_SHADOW = '0 3px 8px 0 rgba(18,35,74,0.12), 0 30px 60px -18px rgba(18,35,74,0.45)'

export const COLUMN_ACCENT: Record<
    KitchenColumn,
    { solid: string; text: string; slot: string; over: string; ring: string }
> = {
    incoming: {
        solid: 'bg-[#B86E00]',
        text: 'text-[#8A5300]',
        slot: 'border-[#E5A23A] bg-[#FFF8EB]',
        over: 'bg-[#FFF1D6]',
        ring: 'outline-[#E5A23A]',
    },
    preparing: {
        solid: 'bg-[#2451C5]',
        text: 'text-[#1E40AF]',
        slot: 'border-[#6F8FE8] bg-[#F3F6FF]',
        over: 'bg-[#D6E2FF]',
        ring: 'outline-[#4D74E0]',
    },
    ready: {
        solid: 'bg-[#1F7A47]',
        text: 'text-[#18653A]',
        slot: 'border-[#5DB485] bg-[#F1FAF4]',
        over: 'bg-[#DDF2E5]',
        ring: 'outline-[#46A672]',
    },
}

type DragMotion = {
    x: MotionValue<number>
    y: MotionValue<number>
    scale: MotionValue<number>
    lift: MotionValue<number>
    opacity: MotionValue<number>
}

/** La tarjeta que sigue al puntero. Va en un portal para flotar sobre todo el tablero. */
export function DragOverlay({
    motionValues,
    width,
    reducedMotion,
    badge,
    onHeight,
    children,
}: {
    motionValues: DragMotion
    width: number
    reducedMotion: boolean
    /** Qué pasará al soltar aquí: mover a otra etapa o "no disponible". */
    badge: { kind: 'move'; column: KitchenColumn } | { kind: 'blocked'; reason: string } | null
    /** Alto real de la tarjeta (cambia al previsualizar la etapa de destino). */
    onHeight: (height: number) => void
    children: ReactNode
}) {
    const { x, y, scale, lift, opacity } = motionValues
    // Inclinación muy sutil según la velocidad horizontal: se siente el peso al moverla.
    const velocity = useVelocity(x)
    const lean = useTransform(velocity, [-1800, 0, 1800], [-3.5, 0, 3.5], { clamp: true })
    const smoothLean = useSpring(lean, { stiffness: 260, damping: 24 })
    const rotate = useTransform(() => (reducedMotion ? 0 : smoothLean.get() * lift.get()))
    const boxShadow = useTransform(lift, [0, 1], [RESTING_SHADOW, LIFTED_SHADOW])
    const inner = useRef<HTMLDivElement>(null)

    useEffect(() => {
        const element = inner.current
        if (!element) return
        const report = () => onHeight(element.offsetHeight)
        report()
        if (typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(report)
        observer.observe(element)
        return () => observer.disconnect()
    }, [onHeight])

    return createPortal(
        <motion.div
            aria-hidden="true"
            data-cy="kitchen-drag-overlay"
            className="pointer-events-none fixed left-0 top-0 z-[90] rounded-2xl will-change-transform"
            style={{ x, y, scale, rotate, opacity, boxShadow, width, transformOrigin: '50% 40%' }}
        >
            <div ref={inner}>{children}</div>
            <AnimatePresence>
                {badge && (
                    <motion.p
                        key={badge.kind === 'move' ? `move-${badge.column}` : 'blocked'}
                        initial={{ opacity: 0, y: 6, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 4, scale: 0.95 }}
                        transition={{ type: 'spring', stiffness: 600, damping: 32 }}
                        className={`absolute -top-3.5 right-3 flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold text-white shadow-[0_6px_16px_-6px_rgba(18,35,74,0.45)] ${badge.kind === 'move' ? COLUMN_ACCENT[badge.column].solid : 'bg-[#B42318]'}`}
                    >
                        {badge.kind === 'move' ? (
                            <>
                                <ArrowRight className="size-3.5" aria-hidden="true" />
                                {KITCHEN_STAGE_LABEL[badge.column]}
                            </>
                        ) : (
                            <>
                                <Ban className="size-3.5" aria-hidden="true" />
                                No disponible
                            </>
                        )}
                    </motion.p>
                )}
            </AnimatePresence>
        </motion.div>,
        document.body,
    )
}

/**
 * Hueco donde quedará la tarjeta. Se abre y se cierra con la misma física que el reacomodo de
 * las demás tarjetas. Al soltar desaparece sin animación: la tarjeta real ocupa su lugar exacto.
 */
export function DropSlot({
    height,
    column,
    mode,
    instantExit,
    reducedMotion,
}: {
    height: number
    column: KitchenColumn
    /** origin: el lugar de donde salió · target: su nuevo lugar en otra etapa · reorder. */
    mode: 'origin' | 'target' | 'reorder'
    instantExit: boolean
    reducedMotion: boolean
}) {
    const present = useIsPresent()
    const accent = COLUMN_ACCENT[column]
    const transition = reducedMotion ? { duration: 0.12 } : settleSpring
    return (
        <motion.div
            data-kitchen-slot=""
            {...(present ? { 'data-kitchen-placeholder': '' } : {})}
            aria-hidden="true"
            layout="position"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height, opacity: 1, transition }}
            exit={
                instantExit
                    ? { height: 0, opacity: 0, transition: { duration: 0 } }
                    : { height: 0, opacity: 0, transition }
            }
            transition={transition}
            className={`relative shrink-0 overflow-hidden rounded-2xl border-2 border-dashed ${mode === 'origin' ? 'border-[#C9D5E6] bg-white/45' : accent.slot}`}
        >
            {mode === 'target' && (
                <p
                    className={`absolute inset-x-0 top-1/2 -translate-y-1/2 px-4 text-center text-sm font-bold ${accent.text}`}
                >
                    Llega al final de {KITCHEN_STAGE_LABEL[column]}
                </p>
            )}
        </motion.div>
    )
}

// ---------------------------------------------------------------------------------------------
// Vuelo: una tarjeta que cambia de columna sin arrastrarla viaja de su lugar al nuevo.

export type CardFlight = {
    orderId: string
    /** Columna a la que va. */
    column: KitchenColumn
    width: number
    /** Ya se midió su destino y está volando. */
    launched: boolean
}

export function useCardFlight(rootRef: RefObject<HTMLElement | null>, reducedMotion: boolean) {
    const [flight, setFlight] = useState<CardFlight | null>(null)
    const x = useMotionValue(0)
    const y = useMotionValue(0)
    const lift = useMotionValue(0)
    const width = useMotionValue(0)
    const timer = useRef<number | null>(null)

    const end = useCallback(() => {
        if (timer.current !== null) window.clearTimeout(timer.current)
        timer.current = null
        setFlight(null)
    }, [])

    /** Toma la foto de dónde está la tarjeta ahora; vuela cuando aparezca en `column`. */
    const launch = useCallback(
        (orderId: string, column: KitchenColumn, from?: HTMLElement | null) => {
            // `from`: otra tarjeta de origen (p. ej. una solicitud aceptada en la bandeja).
            const card =
                from ??
                rootRef.current?.querySelector<HTMLElement>(`[data-kitchen-card="${orderId}"]`)
            const rect = card?.getBoundingClientRect()
            if (!rect?.width || reducedMotion) return
            x.set(rect.left)
            y.set(rect.top)
            width.set(rect.width)
            lift.set(0)
            if (timer.current !== null) window.clearTimeout(timer.current)
            // Si el pedido no llega a su columna (el cambio falló), no se espera más.
            timer.current = window.setTimeout(end, 1_600)
            setFlight({ orderId, column, width: rect.width, launched: false })
        },
        [end, lift, reducedMotion, rootRef, width, x, y],
    )

    /** Llamar en un layout effect cuando cambian las columnas. */
    const land = useCallback(
        (arrived: boolean) => {
            if (!flight || flight.launched || !arrived) return
            const list = rootRef.current?.querySelector<HTMLElement>(
                `[data-kitchen-list="${flight.column}"]`,
            )
            const card = list?.querySelector<HTMLElement>(
                `:scope > [data-kitchen-card="${flight.orderId}"]`,
            )
            const listRect = list?.getBoundingClientRect()
            // Columna oculta (celular, otra pestaña): no hay a dónde volar.
            if (!card || !listRect?.width) {
                end()
                return
            }
            // Destino fuera de la vista de la columna (p. ej. el final de una Entrando larga):
            // la columna baja hasta él antes de medir, para verlo aterrizar.
            const scroller = list?.closest<HTMLElement>('[data-kitchen-scroll]')
            if (scroller) {
                const view = scroller.getBoundingClientRect()
                const cardRect = card.getBoundingClientRect()
                if (cardRect.bottom > view.bottom)
                    scroller.scrollTop += cardRect.bottom - view.bottom + 12
                else if (cardRect.top < view.top) scroller.scrollTop += cardRect.top - view.top - 12
            }
            const landed = list!.getBoundingClientRect()
            setFlight({ ...flight, launched: true })
            const top = landed.top + card.offsetTop
            const left = landed.left + card.offsetLeft
            void Promise.all([
                animate(lift, [0, 1, 0], { duration: 0.5, times: [0, 0.35, 1] }),
                animate(x, left, settleSpring),
                animate(y, top, settleSpring),
                animate(width, card.offsetWidth, settleSpring),
            ]).then(end)
        },
        [end, flight, lift, rootRef, width, x, y],
    )

    useEffect(
        () => () => {
            if (timer.current !== null) window.clearTimeout(timer.current)
        },
        [],
    )

    return { flight, launch, land, motion: { x, y, lift, width } }
}

export function FlightOverlay({
    motionValues,
    children,
}: {
    /** `width` anima del ancho de origen al de la tarjeta en su columna. */
    motionValues: {
        x: MotionValue<number>
        y: MotionValue<number>
        lift: MotionValue<number>
        width: MotionValue<number>
    }
    children: ReactNode
}) {
    const { x, y, lift, width } = motionValues
    const scale = useTransform(lift, [0, 1], [1, 1.025])
    const boxShadow = useTransform(lift, [0, 1], [RESTING_SHADOW, LIFTED_SHADOW])
    return createPortal(
        <motion.div
            aria-hidden="true"
            className="pointer-events-none fixed left-0 top-0 z-[85] rounded-2xl will-change-transform"
            style={{ x, y, scale, boxShadow, width }}
        >
            {children}
        </motion.div>,
        document.body,
    )
}
