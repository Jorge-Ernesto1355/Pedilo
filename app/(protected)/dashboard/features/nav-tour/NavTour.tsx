'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
    AnimatePresence,
    motion,
    useReducedMotion,
    type Transition,
    type Variants,
} from 'motion/react'
import {
    Armchair,
    ArrowLeft,
    ArrowRight,
    Boxes,
    Ellipsis,
    LayoutDashboard,
    ShoppingBag,
    X,
    type LucideIcon,
} from 'lucide-react'
import { moreLinks } from '../../components/DashboardMoreMenu'
import { finishNavTour, isNavTourPending, type NavTourStepId } from './navTourStorage'

type Step = { id: NavTourStepId; label: string; title: string; body: string; icon: LucideIcon }

const STEPS: Step[] = [
    {
        id: 'resumen',
        label: 'Resumen',
        title: 'Cómo va tu negocio',
        body: 'Es lo primero que ves al entrar: tus ganancias y la actividad de tu menú. Cambia el periodo para comparar días o semanas.',
        icon: LayoutDashboard,
    },
    {
        id: 'mesas',
        label: 'Mesas',
        title: 'Pedidos desde la mesa',
        body: 'Da de alta tus mesas y cada una tendrá su propio QR. Aquí ves qué mesa te llama y qué pedido falta por aceptar.',
        icon: Armchair,
    },
    {
        id: 'pedidos',
        label: 'Pedidos',
        title: 'Tu comanda de cocina',
        body: 'Aquí llega cada pedido en curso. Presiona «Preparar» cuando empieces con uno; el número rojo te avisa de los nuevos.',
        icon: ShoppingBag,
    },
    {
        id: 'inventario',
        label: 'Inventario',
        title: 'Lo que tienes y lo que se acaba',
        body: 'Lleva la cuenta de tus insumos y recibe un aviso cuando algo se esté acabando, antes de quedarte sin él.',
        icon: Boxes,
    },
    {
        id: 'mas',
        label: 'Más',
        title: 'Todo lo demás',
        body: `${listLabels(moreLinks.map((link) => link.label))}: lo que revisas de vez en cuando vive aquí.`,
        icon: Ellipsis,
    },
]

function listLabels(labels: string[]) {
    if (labels.length < 2) return labels.join('')
    return `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`
}

const START_DELAY_MS = 700
const RETRY_MS = 800
const OTHER_MODAL = '[aria-modal="true"]:not([data-nav-tour])'
/** Aire alrededor del enlace iluminado. */
const SPOT_PAD = 6
const GAP = 16
const EDGE = 12
const CARD_MAX = 340

const SPOT_SPRING: Transition = { type: 'spring', stiffness: 210, damping: 26, mass: 0.9 }
// Un poco más suelto que el reflector: la ventanita llega justo después, como si lo siguiera.
const CARD_SPRING: Transition = { type: 'spring', stiffness: 170, damping: 22, mass: 1 }
const INSTANT: Transition = { duration: 0 }

type Rect = { top: number; left: number; width: number; height: number }

function findTarget(id: NavTourStepId) {
    const candidates = document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)
    for (const element of candidates) {
        const rect = element.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) return rect
    }
    return null
}

function measureStep(stepIndex: number) {
    const target = findTarget(STEPS[stepIndex].id)
    return {
        viewport: { width: window.innerWidth, height: window.innerHeight },
        rect: target && {
            top: target.top - SPOT_PAD,
            left: target.left - SPOT_PAD,
            width: target.width + SPOT_PAD * 2,
            height: target.height + SPOT_PAD * 2,
        },
    }
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

const contentVariants: Variants = {
    enter: (direction: number) => ({ opacity: 0, x: direction * 48, filter: 'blur(6px)' }),
    center: { opacity: 1, x: 0, filter: 'blur(0px)' },
    exit: (direction: number) => ({ opacity: 0, x: direction * -48, filter: 'blur(6px)' }),
}

/**
 * Al terminar los primeros pasos, enseña los cinco enlaces de la barra, de Resumen a Más. Un
 * reflector se cierra desde toda la pantalla hasta el primer enlace y salta de uno a otro; la
 * ventanita con la explicación lo sigue. Se muestra una vez por negocio (ver navTourStorage.ts).
 */
export function NavTour({ businessId, pathname }: { businessId: string; pathname: string }) {
    const [open, setOpen] = useState(false)
    const [index, setIndex] = useState(0)
    const [direction, setDirection] = useState(1)
    const [rect, setRect] = useState<Rect | null>(null)
    const [viewport, setViewport] = useState({ width: 0, height: 0 })
    const reduceMotion = Boolean(useReducedMotion())
    const nextRef = useRef<HTMLButtonElement>(null)
    const titleId = useId()

    function place(stepIndex: number) {
        const measured = measureStep(stepIndex)
        setViewport(measured.viewport)
        setRect(measured.rect)
    }
    const step = STEPS[index]
    const isLast = index === STEPS.length - 1

    useEffect(() => {
        if (pathname !== '/dashboard' || !isNavTourPending(businessId)) return
        let timer: number | undefined
        // Espera a que la página se asiente y a que no haya otro modal encima (p. ej. un logro
        // recién desbloqueado): el recorrido empieza cuando la pantalla queda libre.
        const tryStart = () => {
            if (!findTarget(STEPS[0].id) || document.querySelector(OTHER_MODAL)) {
                timer = window.setTimeout(tryStart, RETRY_MS)
                return
            }
            window.scrollTo({ top: 0 })
            place(0)
            setIndex(0)
            setDirection(1)
            setOpen(true)
        }
        timer = window.setTimeout(tryStart, START_DELAY_MS)
        return () => window.clearTimeout(timer)
    }, [businessId, pathname])

    const close = useCallback(() => {
        finishNavTour(businessId)
        setOpen(false)
    }, [businessId])

    const go = useCallback(
        (delta: 1 | -1) => {
            if (delta === 1 && index === STEPS.length - 1) return close()
            const next = clamp(index + delta, 0, STEPS.length - 1)
            if (next === index) return
            place(next)
            setDirection(delta)
            setIndex(next)
        },
        [close, index],
    )

    useEffect(() => {
        if (!open) return
        const root = document.documentElement
        const previousOverflow = root.style.overflow
        root.style.overflow = 'hidden'
        const remeasure = () => place(index)
        function handleKey(event: KeyboardEvent) {
            if (event.key === 'Escape') close()
            else if (event.key === 'ArrowRight') go(1)
            else if (event.key === 'ArrowLeft') go(-1)
        }
        window.addEventListener('resize', remeasure)
        window.addEventListener('scroll', remeasure, true)
        document.addEventListener('keydown', handleKey)
        return () => {
            root.style.overflow = previousOverflow
            window.removeEventListener('resize', remeasure)
            window.removeEventListener('scroll', remeasure, true)
            document.removeEventListener('keydown', handleKey)
        }
    }, [open, index, close, go])

    useEffect(() => {
        if (open) nextRef.current?.focus({ preventScroll: true })
    }, [open, index])

    if (typeof document === 'undefined') return null

    const fullScreen = {
        top: 0,
        left: 0,
        width: viewport.width,
        height: viewport.height,
        borderRadius: 0,
    }

    // En escritorio la barra va arriba y la ventanita cae debajo del enlace; en el celular la barra
    // va abajo y la ventanita sale hacia arriba.
    let card: {
        below: boolean
        width: number
        left: number
        top?: number
        bottom?: number
        arrow: number
    } | null = null
    if (rect) {
        const below = rect.top + rect.height / 2 < viewport.height / 2
        const width = Math.min(CARD_MAX, viewport.width - EDGE * 2)
        const center = rect.left + rect.width / 2
        const left = clamp(center - width / 2, EDGE, viewport.width - width - EDGE)
        card = {
            below,
            width,
            left,
            arrow: clamp(center - left, 22, width - 22),
            ...(below
                ? { top: rect.top + rect.height + GAP }
                : { bottom: viewport.height - rect.top + GAP }),
        }
    }

    const Icon = step.icon

    return createPortal(
        <AnimatePresence>
            {open && rect && card && (
                <motion.div
                    key="nav-tour"
                    className="fixed inset-0 z-[10000]"
                    exit={{ opacity: 1 }}
                >
                    {/* Bloquea la página mientras dura el recorrido; el oscurecido lo pinta el reflector. */}
                    <motion.div
                        aria-hidden="true"
                        className="absolute inset-0"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                    />

                    <motion.div
                        aria-hidden="true"
                        className="pointer-events-none absolute shadow-[0_0_0_2px_rgb(255_255_255_/_0.95),0_0_0_200vmax_rgb(10_22_48_/_0.58)]"
                        initial={
                            reduceMotion ? { ...rect, borderRadius: 14, opacity: 0 } : fullScreen
                        }
                        animate={{ ...rect, borderRadius: 14, opacity: 1 }}
                        exit={
                            reduceMotion
                                ? { opacity: 0, transition: { duration: 0.15 } }
                                : {
                                      ...fullScreen,
                                      opacity: 0,
                                      transition: { duration: 0.42, ease: [0.4, 0, 0.2, 1] },
                                  }
                        }
                        transition={
                            reduceMotion ? INSTANT : { ...SPOT_SPRING, opacity: { duration: 0.2 } }
                        }
                    >
                        {!reduceMotion && (
                            <motion.span
                                key={step.id}
                                className="absolute inset-0 rounded-[inherit] border-2 border-white"
                                initial={{ opacity: 0, scale: 1 }}
                                animate={{ opacity: [0, 0.9, 0], scale: [1, 1, 1.45] }}
                                transition={{ duration: 0.9, delay: 0.32, ease: 'easeOut' }}
                            />
                        )}
                    </motion.div>

                    <motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby={titleId}
                        data-nav-tour
                        className="absolute rounded-[20px] border border-[#DCE5F3] bg-white shadow-[0_24px_60px_rgb(10_22_48_/_0.28)]"
                        style={{
                            width: card.width,
                            transformOrigin: `${card.arrow}px ${card.below ? '0%' : '100%'}`,
                        }}
                        initial={
                            reduceMotion
                                ? {
                                      opacity: 0,
                                      left: card.left,
                                      top: card.top,
                                      bottom: card.bottom,
                                  }
                                : {
                                      opacity: 0,
                                      scale: 0.82,
                                      y: card.below ? -14 : 14,
                                      filter: 'blur(10px)',
                                      left: card.left,
                                      top: card.top,
                                      bottom: card.bottom,
                                  }
                        }
                        animate={{
                            opacity: 1,
                            scale: 1,
                            y: 0,
                            filter: 'blur(0px)',
                            left: card.left,
                            top: card.top,
                            bottom: card.bottom,
                        }}
                        exit={
                            reduceMotion
                                ? { opacity: 0, transition: { duration: 0.12 } }
                                : {
                                      opacity: 0,
                                      scale: 0.9,
                                      y: card.below ? -8 : 8,
                                      filter: 'blur(6px)',
                                      transition: { duration: 0.2, ease: 'easeIn' },
                                  }
                        }
                        transition={
                            reduceMotion
                                ? { duration: 0.15 }
                                : {
                                      ...CARD_SPRING,
                                      opacity: { duration: 0.25 },
                                      filter: { duration: 0.3 },
                                      scale: { type: 'spring', stiffness: 320, damping: 20 },
                                      delay: 0.12,
                                  }
                        }
                    >
                        {/* Flechita que apunta al enlace. */}
                        <motion.span
                            aria-hidden="true"
                            className={`absolute size-3.5 rotate-45 border-[#DCE5F3] bg-white ${card.below ? '-top-[7.5px] border-l border-t' : '-bottom-[7.5px] border-b border-r'}`}
                            initial={false}
                            animate={{ left: card.arrow - 7 }}
                            transition={reduceMotion ? INSTANT : CARD_SPRING}
                        />

                        <div className="relative overflow-hidden rounded-[20px] p-5">
                            <button
                                type="button"
                                onClick={close}
                                aria-label="Saltar recorrido"
                                data-tooltip="off"
                                className="absolute right-3 top-3 z-10 grid size-8 place-items-center rounded-lg text-[#8996A9] transition-colors hover:bg-[#F5F8FC] hover:text-[#243556] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                            >
                                <X className="size-4" />
                            </button>

                            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
                                <motion.div
                                    key={step.id}
                                    custom={direction}
                                    variants={reduceMotion ? undefined : contentVariants}
                                    initial={reduceMotion ? { opacity: 0 } : 'enter'}
                                    animate={reduceMotion ? { opacity: 1 } : 'center'}
                                    exit={reduceMotion ? { opacity: 0 } : 'exit'}
                                    transition={{ type: 'spring', stiffness: 260, damping: 28 }}
                                >
                                    <div className="flex items-center gap-3 pr-8">
                                        <motion.span
                                            aria-hidden="true"
                                            className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#EAF0FF] text-[#1E40AF]"
                                            initial={
                                                reduceMotion ? false : { scale: 0, rotate: -35 }
                                            }
                                            animate={{ scale: 1, rotate: 0 }}
                                            transition={{
                                                type: 'spring',
                                                stiffness: 380,
                                                damping: 16,
                                                delay: 0.1,
                                            }}
                                        >
                                            <Icon className="size-5" strokeWidth={2.2} />
                                        </motion.span>
                                        <div className="min-w-0">
                                            <p className="text-[11px] font-bold uppercase tracking-[.16em] text-[#2451C5]">
                                                {step.label} · {index + 1} de {STEPS.length}
                                            </p>
                                            <h2
                                                id={titleId}
                                                className="mt-0.5 text-base font-bold leading-snug text-[#10224A]"
                                            >
                                                {step.title}
                                            </h2>
                                        </div>
                                    </div>
                                    <motion.p
                                        className="mt-3 text-sm leading-6 text-[#4D5D78]"
                                        initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ duration: 0.3, delay: 0.16 }}
                                    >
                                        {step.body}
                                    </motion.p>
                                </motion.div>
                            </AnimatePresence>

                            <div
                                className="mt-4 flex gap-1"
                                role="progressbar"
                                aria-label="Avance del recorrido"
                                aria-valuemin={1}
                                aria-valuemax={STEPS.length}
                                aria-valuenow={index + 1}
                            >
                                {STEPS.map((item, position) => (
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
                                                    ? INSTANT
                                                    : { duration: 0.45, ease: [0.22, 1, 0.36, 1] }
                                            }
                                        />
                                    </span>
                                ))}
                            </div>

                            <div className="mt-4 flex items-center justify-between gap-2">
                                <button
                                    type="button"
                                    onClick={() => go(-1)}
                                    disabled={index === 0}
                                    data-tooltip="off"
                                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#C9D7EA] px-3.5 text-sm font-semibold text-[#243556] transition-colors hover:bg-[#F5F8FC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                                >
                                    <ArrowLeft aria-hidden="true" className="size-4" />
                                    Anterior
                                </button>
                                <button
                                    ref={nextRef}
                                    type="button"
                                    onClick={() => go(1)}
                                    data-tooltip="off"
                                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#1E40AF] px-4 text-sm font-bold text-white shadow-[0_10px_22px_rgb(30_64_175_/_0.2)] transition-colors hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/25"
                                >
                                    {isLast ? '¡Listo!' : 'Siguiente'}
                                    {!isLast && (
                                        <ArrowRight aria-hidden="true" className="size-4" />
                                    )}
                                </button>
                            </div>
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>,
        document.body,
    )
}
