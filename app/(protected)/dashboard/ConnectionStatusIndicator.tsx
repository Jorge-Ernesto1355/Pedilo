'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RotateCw } from 'lucide-react'
import { useOrderEventsStore, type OrderEventsConnectionStatus } from '@/store/orderEventsStore'

type Tone = 'green' | 'amber' | 'red' | 'gray'

const TONE_DOT: Record<Tone, string> = {
    green: 'bg-[#2E9B62]',
    amber: 'bg-[#D49A22]',
    red: 'bg-[#C94040]',
    gray: 'bg-[#A3AEBF]',
}

export type ConnectionStatusInfo = {
    tone: Tone
    label: string
    description: string
    /** Dato extra del estado: desde cuándo está conectado o en qué intento va. */
    detail: string | null
    /** Sin conexión definitiva: la única salida es recargar. */
    canReload: boolean
}

/** Qué decirle al restaurante según el estado de la conexión en tiempo real (SSE) de comandas. */
export function connectionStatusInfo(
    status: OrderEventsConnectionStatus,
    context: {
        lastError?: string | null
        reconnectAttempts?: number
        lastConnectedAt?: string | null
    } = {},
): ConnectionStatusInfo {
    switch (status) {
        case 'connected':
            return {
                tone: 'green',
                label: 'En tiempo real',
                description: 'Las comandas y los pedidos nuevos aparecen solos, sin recargar.',
                detail: context.lastConnectedAt
                    ? `Conectado desde las ${formatTime(context.lastConnectedAt)}`
                    : null,
                canReload: false,
            }
        case 'reconnecting':
            return {
                tone: 'amber',
                label: 'Reconectando…',
                description:
                    'Se perdió la conexión y se está recuperando sola. Mientras tanto, los pedidos nuevos pueden tardar en aparecer.',
                detail:
                    context.reconnectAttempts && context.reconnectAttempts > 0
                        ? `Intento ${context.reconnectAttempts}`
                        : null,
                canReload: false,
            }
        case 'error':
            return {
                tone: 'red',
                label: 'Sin conexión',
                description: `${context.lastError ?? 'No se pudo conectar al tiempo real.'} Los pedidos nuevos no aparecerán hasta que recargues la página.`,
                detail: null,
                canReload: true,
            }
        case 'disconnected':
            return {
                tone: 'gray',
                label: 'Sin tiempo real',
                description: 'No hay un negocio activo del que recibir pedidos.',
                detail: null,
                canReload: false,
            }
        default:
            return {
                tone: 'amber',
                label: 'Conectando…',
                description: 'Abriendo la conexión en tiempo real. Tarda unos segundos.',
                detail: null,
                canReload: false,
            }
    }
}

const LEGEND: { tone: Tone; label: string }[] = [
    { tone: 'green', label: 'En tiempo real' },
    { tone: 'amber', label: 'Conectando o reconectando' },
    { tone: 'red', label: 'Sin conexión' },
]

/**
 * Punto de estado de la conexión en tiempo real de comandas, en la barra del panel. Se abre al
 * pasar el mouse o al tocarlo (en tableta no hay hover); se cierra con Esc o tocando fuera.
 */
export function ConnectionStatusIndicator() {
    const status = useOrderEventsStore((state) => state.connectionStatus)
    const lastError = useOrderEventsStore((state) => state.lastError)
    const reconnectAttempts = useOrderEventsStore((state) => state.reconnectAttempts)
    const lastConnectedAt = useOrderEventsStore((state) => state.lastConnectedAt)
    const info = connectionStatusInfo(status, { lastError, reconnectAttempts, lastConnectedAt })
    const [open, setOpen] = useState(false)
    // Abierto con clic/toque: no se cierra al sacar el mouse.
    const [pinned, setPinned] = useState(false)
    const rootRef = useRef<HTMLDivElement>(null)
    const buttonRef = useRef<HTMLButtonElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)
    const panelId = useId()
    // El panel va en un portal sobre `body`: dentro de la barra (que tiene su propio z-index)
    // quedaba detrás de lo que estuviera en una capa más alta de la página.
    const [position, setPosition] = useState<{ top: number; right: number } | null>(null)

    useLayoutEffect(() => {
        if (!open) return
        function place() {
            const rect = buttonRef.current?.getBoundingClientRect()
            if (!rect) return
            // La flecha (a 28px del borde derecho del panel) queda justo bajo el punto.
            setPosition({ top: rect.bottom, right: window.innerWidth - rect.right - 12 })
        }
        place()
        window.addEventListener('resize', place)
        window.addEventListener('scroll', place, true)
        return () => {
            window.removeEventListener('resize', place)
            window.removeEventListener('scroll', place, true)
        }
    }, [open])

    useEffect(() => {
        if (!open) return
        function close() {
            setOpen(false)
            setPinned(false)
        }
        function onPointerDown(event: PointerEvent) {
            const target = event.target as Node
            if (rootRef.current?.contains(target) || panelRef.current?.contains(target)) return
            close()
        }
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') close()
        }
        document.addEventListener('pointerdown', onPointerDown)
        document.addEventListener('keydown', onKeyDown)
        return () => {
            document.removeEventListener('pointerdown', onPointerDown)
            document.removeEventListener('keydown', onKeyDown)
        }
    }, [open])

    return (
        <div
            ref={rootRef}
            data-testid="connection-status"
            data-status={status}
            className="relative hidden lg:block"
            onMouseEnter={() => setOpen(true)}
            onMouseLeave={() => {
                if (!pinned) setOpen(false)
            }}
        >
            <button
                ref={buttonRef}
                type="button"
                aria-label={`Conexión en tiempo real: ${info.label}`}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => {
                    const next = !(open && pinned)
                    setOpen(next)
                    setPinned(next)
                }}
                className="group grid size-8 place-items-center rounded-full outline-none transition hover:bg-[#F1F5FB] focus-visible:ring-2 focus-visible:ring-[#2451C5]/30"
            >
                <span className="relative grid size-2.5 place-items-center" aria-hidden="true">
                    {info.tone === 'amber' && (
                        <span
                            className={`absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping ${TONE_DOT.amber}`}
                        />
                    )}
                    <span className={`relative size-2.5 rounded-full ${TONE_DOT[info.tone]}`} />
                </span>
            </button>
            {open &&
                position &&
                typeof document !== 'undefined' &&
                createPortal(
                    // El margen superior es un puente invisible: el mouse llega al panel sin cerrarlo.
                    // (React trata el portal como hijo del punto: pasar a él no cuenta como salir.)
                    <div
                        ref={panelRef}
                        id={panelId}
                        className="fixed z-[9999] pt-2.5"
                        style={{ top: position.top, right: position.right }}
                    >
                        <div className="relative w-72 rounded-xl border border-[#DCE5F3] bg-white p-3.5 text-left shadow-[0_12px_30px_rgb(20_48_105_/_0.14)]">
                            {/* Flecha que apunta al punto. */}
                            <span
                                aria-hidden="true"
                                className="absolute -top-[6px] right-[22px] size-3 rotate-45 border-l border-t border-[#DCE5F3] bg-white"
                            />
                            <p className="flex items-center gap-2 text-sm font-bold text-[#12234A]">
                                <span
                                    aria-hidden="true"
                                    className={`size-2 shrink-0 rounded-full ${TONE_DOT[info.tone]}`}
                                />
                                {info.label}
                            </p>
                            <p className="mt-1.5 text-xs leading-5 text-[#52627B]">
                                {info.description}
                            </p>
                            {info.detail && (
                                <p className="mt-1 text-[11px] font-semibold text-[#8996A9]">
                                    {info.detail}
                                </p>
                            )}
                            {info.canReload && (
                                <button
                                    type="button"
                                    onClick={() => window.location.reload()}
                                    className="mt-2.5 inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#1E40AF] px-3 text-xs font-bold text-white transition hover:bg-[#2451C5]"
                                >
                                    <RotateCw className="size-3.5" aria-hidden="true" />
                                    Recargar
                                </button>
                            )}
                            <ul className="mt-3 space-y-1 border-t border-[#E8EEF6] pt-2.5 text-[11px] text-[#65738A]">
                                {LEGEND.map((item) => (
                                    <li key={item.tone} className="flex items-center gap-2">
                                        <span
                                            aria-hidden="true"
                                            className={`size-1.5 shrink-0 rounded-full ${TONE_DOT[item.tone]}`}
                                        />
                                        {item.label}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </div>,
                    document.body,
                )}
        </div>
    )
}

function formatTime(iso: string) {
    const date = new Date(iso)
    if (Number.isNaN(date.getTime())) return ''
    return date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })
}
