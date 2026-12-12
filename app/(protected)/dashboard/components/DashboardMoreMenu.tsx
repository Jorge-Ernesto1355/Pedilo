'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion, type Transition } from 'motion/react'
import {
    Award,
    BarChart3,
    ChevronDown,
    Ellipsis,
    Package,
    Percent,
    Users,
    type LucideIcon,
} from 'lucide-react'
import { IntentLink } from './IntentLink'
import { loadMoreUsage, rankMoreLinks, useMoreUsageKey } from './moreLinksUsage'

export type MoreLink = {
    href: string
    label: string
    description: string
    icon: LucideIcon
}

// Secciones que se visitan de vez en cuando, no en cada pedido. Las que tienen avisos
// en vivo (Pedidos, Mesas, Inventario) se quedan siempre a la vista en la barra.
// Este es el orden por defecto (y el del recorrido guiado); al abrir el menú se reordena
// según el uso en este dispositivo (ver moreLinksUsage).
export const moreLinks: MoreLink[] = [
    {
        href: '/dashboard/products',
        label: 'Productos',
        description: 'Lo que vendes y sus precios',
        icon: Package,
    },
    {
        href: '/dashboard/sales',
        label: 'Ventas',
        description: 'Lo que vendiste en cada periodo',
        icon: BarChart3,
    },
    {
        href: '/dashboard/customers',
        label: 'Clientes',
        description: 'Quién te compra y cuántas veces',
        icon: Users,
    },
    {
        href: '/dashboard/discounts',
        label: 'Descuentos',
        description: 'Promociones para tu menú',
        icon: Percent,
    },
    {
        href: '/dashboard/achievements',
        label: 'Logros',
        description: 'Tu libreta de sellos',
        icon: Award,
    },
]

export function isMoreActive(pathname: string) {
    return moreLinks.some((link) => pathname.startsWith(link.href))
}

// Salida rápida y entrada con desaceleración larga: se siente inmediata, sin rebote.
const EASE_OUT = [0.22, 1, 0.36, 1] as const

function useDismiss(
    open: boolean,
    close: (restoreFocus: boolean) => void,
    refs: Array<React.RefObject<HTMLElement | null>>,
) {
    const closeRef = useRef(close)
    const refsRef = useRef(refs)
    useEffect(() => {
        closeRef.current = close
        refsRef.current = refs
    })

    useEffect(() => {
        if (!open) return
        function handlePointerDown(event: PointerEvent) {
            const target = event.target as Node
            if (refsRef.current.some((ref) => ref.current?.contains(target))) return
            closeRef.current(false)
        }
        function handleKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') closeRef.current(true)
        }
        document.addEventListener('pointerdown', handlePointerDown)
        document.addEventListener('keydown', handleKeyDown)
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown)
            document.removeEventListener('keydown', handleKeyDown)
        }
    }, [open])
}

/** Escritorio: botón "Más" en la barra con un panel que cae desde él. */
export function DashboardMoreMenu({
    pathname,
    showLabel,
}: {
    pathname: string
    showLabel: string
}) {
    const [open, setOpen] = useState(false)
    const panelId = useId()
    const [position, setPosition] = useState({ top: 0, left: 0 })
    const buttonRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const active = isMoreActive(pathname)

    function close(restoreFocus: boolean) {
        setOpen(false)
        if (restoreFocus) buttonRef.current?.focus()
    }
    useDismiss(open, close, [buttonRef, panelRef])

    function updatePosition() {
        const rect = buttonRef.current?.getBoundingClientRect()
        if (rect) setPosition({ top: rect.bottom + 10, left: rect.left })
    }

    useEffect(() => {
        if (!open) return
        window.addEventListener('resize', updatePosition)
        window.addEventListener('scroll', updatePosition, true)
        return () => {
            window.removeEventListener('resize', updatePosition)
            window.removeEventListener('scroll', updatePosition, true)
        }
    }, [open])

    const panelTransition: Transition = reduceMotion
        ? { duration: 0.12 }
        : { duration: 0.22, ease: EASE_OUT }

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                aria-expanded={open}
                aria-controls={panelId}
                aria-label="Más secciones"
                data-tour="mas"
                title="Más"
                onClick={() => {
                    updatePosition()
                    setOpen((value) => !value)
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold transition-colors ${
                    active || open
                        ? 'bg-[#EAF0FF] text-[#1E40AF]'
                        : 'text-[#65738A] hover:bg-[#F5F8FC] hover:text-[#1E40AF]'
                }`}
            >
                <Ellipsis className="size-4 shrink-0" />
                <span className={showLabel}>Más</span>
                <motion.span
                    aria-hidden="true"
                    animate={{ rotate: open ? 180 : 0 }}
                    transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: EASE_OUT }}
                    className="grid"
                >
                    <ChevronDown className="size-3.5" />
                </motion.span>
            </button>

            {/* En un portal: el contenido de algunas páginas apila por encima del encabezado. */}
            {typeof document !== 'undefined' &&
                createPortal(
                    <AnimatePresence>
                        {open && (
                            <motion.div
                                ref={panelRef}
                                id={panelId}
                                key="panel"
                                initial={
                                    reduceMotion
                                        ? { opacity: 0 }
                                        : { opacity: 0, y: -6, scale: 0.97 }
                                }
                                animate={{
                                    opacity: 1,
                                    y: 0,
                                    scale: 1,
                                    transition: panelTransition,
                                }}
                                exit={
                                    reduceMotion
                                        ? { opacity: 0, transition: { duration: 0.1 } }
                                        : {
                                              opacity: 0,
                                              y: -4,
                                              scale: 0.98,
                                              transition: { duration: 0.12, ease: 'easeIn' },
                                          }
                                }
                                style={{
                                    transformOrigin: 'top left',
                                    top: position.top,
                                    left: position.left,
                                }}
                                className="fixed z-[9999] w-72 rounded-xl border border-[#DCE5F3] bg-white p-1.5 shadow-[0_16px_35px_rgb(18_35_74_/_0.14)]"
                            >
                                <MoreLinkList
                                    pathname={pathname}
                                    onNavigate={() => setOpen(false)}
                                    reduceMotion={Boolean(reduceMotion)}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>,
                    document.body,
                )}
        </>
    )
}

/** Celular: pestaña "Más" de la barra inferior con una hoja que sale de detrás de la barra. */
export function DashboardMoreTab({ pathname }: { pathname: string }) {
    const [open, setOpen] = useState(false)
    const sheetId = useId()
    const buttonRef = useRef<HTMLButtonElement>(null)
    const sheetRef = useRef<HTMLDivElement>(null)
    const reduceMotion = useReducedMotion()
    const active = isMoreActive(pathname)
    const highlighted = active || open

    function close(restoreFocus: boolean) {
        setOpen(false)
        if (restoreFocus) buttonRef.current?.focus()
    }
    useDismiss(open, close, [buttonRef, sheetRef])

    const sheet = (
        <AnimatePresence>
            {open && (
                // Capa recortada justo en el borde de la barra inferior: la hoja sale de detrás
                // de la barra, y la barra queda sin oscurecer y con "Más" a la mano para cerrar.
                <motion.div
                    key="layer"
                    className="fixed inset-x-0 top-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-[95] overflow-hidden md:hidden"
                >
                    <motion.div
                        key="backdrop"
                        aria-hidden="true"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1, transition: { duration: 0.2 } }}
                        exit={{ opacity: 0, transition: { duration: 0.16 } }}
                        className="absolute inset-0 bg-[#12234A]/20"
                    />
                    <motion.div
                        key="sheet"
                        ref={sheetRef}
                        id={sheetId}
                        role="dialog"
                        aria-label="Más secciones"
                        initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
                        animate={
                            reduceMotion
                                ? { opacity: 1, transition: { duration: 0.12 } }
                                : {
                                      y: 0,
                                      transition: {
                                          type: 'spring',
                                          stiffness: 520,
                                          damping: 44,
                                          mass: 0.9,
                                      },
                                  }
                        }
                        exit={
                            reduceMotion
                                ? { opacity: 0, transition: { duration: 0.1 } }
                                : {
                                      y: '100%',
                                      transition: { duration: 0.18, ease: [0.4, 0, 1, 1] },
                                  }
                        }
                        drag={reduceMotion ? false : 'y'}
                        dragConstraints={{ top: 0, bottom: 0 }}
                        dragElastic={{ top: 0.04, bottom: 0.7 }}
                        onDragEnd={(_, info) => {
                            if (info.offset.y > 56 || info.velocity.y > 420) setOpen(false)
                        }}
                        className="absolute inset-x-0 bottom-0 touch-none rounded-t-2xl border-t border-[#DCE5F3] bg-white px-3 pb-3 pt-2"
                    >
                        <div
                            className="mx-auto mb-2 h-1 w-9 rounded-full bg-[#DCE5F3]"
                            aria-hidden="true"
                        />
                        <div className="mx-auto max-w-md">
                            <MoreLinkList
                                pathname={pathname}
                                onNavigate={() => setOpen(false)}
                                reduceMotion={Boolean(reduceMotion)}
                                large
                            />
                        </div>
                    </motion.div>
                </motion.div>
            )}
        </AnimatePresence>
    )

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                aria-expanded={open}
                aria-controls={sheetId}
                aria-label="Más secciones"
                data-tour="mas"
                onClick={() => setOpen((value) => !value)}
                className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-lg text-[9px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF] focus-visible:ring-offset-2 ${
                    highlighted ? 'text-[#1E40AF]' : 'text-[#8996A9] hover:text-[#1E40AF]'
                }`}
            >
                <span
                    className={`grid size-7 place-items-center rounded-lg transition-colors ${highlighted ? 'bg-[#EAF0FF]' : ''}`}
                >
                    <motion.span
                        className="grid"
                        animate={{ rotate: open ? 90 : 0 }}
                        transition={
                            reduceMotion ? { duration: 0 } : { duration: 0.24, ease: EASE_OUT }
                        }
                    >
                        <Ellipsis className="size-4" strokeWidth={highlighted ? 2.4 : 2} />
                    </motion.span>
                </span>
                <span className="truncate px-0.5">Más</span>
            </button>
            {typeof document !== 'undefined' && createPortal(sheet, document.body)}
        </>
    )
}

function MoreLinkList({
    pathname,
    onNavigate,
    reduceMotion,
    large = false,
}: {
    pathname: string
    onNavigate: () => void
    reduceMotion: boolean
    large?: boolean
}) {
    const usageKey = useMoreUsageKey()
    // La lista solo existe con el menú abierto (nunca en el HTML del servidor): el orden se
    // calcula al abrir y se queda fijo mientras está abierto, sin brincos bajo el dedo.
    const [links] = useState(() => rankMoreLinks(moreLinks, loadMoreUsage(usageKey), Date.now()))
    return (
        <motion.ul
            initial="hidden"
            animate="shown"
            variants={{
                shown: {
                    transition: { staggerChildren: reduceMotion ? 0 : 0.03, delayChildren: 0.02 },
                },
            }}
            className="grid gap-0.5"
        >
            {links.map((link) => {
                const Icon = link.icon
                const current = pathname.startsWith(link.href)
                return (
                    <motion.li
                        key={link.href}
                        variants={
                            reduceMotion
                                ? undefined
                                : {
                                      hidden: { opacity: 0, y: 4 },
                                      shown: {
                                          opacity: 1,
                                          y: 0,
                                          transition: { duration: 0.2, ease: EASE_OUT },
                                      },
                                  }
                        }
                    >
                        <IntentLink
                            href={link.href}
                            onClick={onNavigate}
                            aria-current={current ? 'page' : undefined}
                            className={`group flex items-center gap-3 rounded-lg px-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2451C5] ${
                                large ? 'py-2.5' : 'py-2'
                            } ${current ? 'bg-[#EAF0FF]' : 'hover:bg-[#F5F8FC]'}`}
                        >
                            <span
                                className={`grid shrink-0 place-items-center rounded-lg transition-colors ${
                                    large ? 'size-10' : 'size-8'
                                } ${
                                    current
                                        ? 'bg-white text-[#1E40AF]'
                                        : 'bg-[#F5F8FC] text-[#65738A] group-hover:bg-white group-hover:text-[#1E40AF]'
                                }`}
                            >
                                <Icon className={large ? 'size-[18px]' : 'size-4'} />
                            </span>
                            <span className="min-w-0">
                                <span
                                    className={`block font-semibold ${large ? 'text-[15px]' : 'text-sm'} ${
                                        current ? 'text-[#1E40AF]' : 'text-[#12234A]'
                                    }`}
                                >
                                    {link.label}
                                </span>
                                <span className="block truncate text-xs text-[#65738A]">
                                    {link.description}
                                </span>
                            </span>
                        </IntentLink>
                    </motion.li>
                )
            })}
        </motion.ul>
    )
}
