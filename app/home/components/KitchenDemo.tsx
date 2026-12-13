'use client'

import { Check, MessageSquare } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

// Versión mínima del tablero de cocina (datos de demostración). Mismas columnas y misma barra
// de Enter que el tablero real: cada Enter mueve el siguiente pedido un paso a la derecha.

const columns = [
    { title: 'Entrando', dot: 'bg-[#f5a000]', surface: 'bg-[#eef2f7]' },
    { title: 'Preparando', dot: 'bg-[#315fe8]', surface: 'bg-[#e4ecff]' },
    { title: 'Listos', dot: 'bg-[#39a86b]', surface: 'bg-[#eef2f7]' },
] as const

const stageLabel = ['Entrando', 'Preparando', 'Listo', 'Entregado']

// Como en el ticket real: lo que se quita va en rojo y el comentario del cliente en ámbar.
type DemoItem = { line: string; without?: string; note?: string }

const items: DemoItem[] = [
    { line: '2 × BBQ Bacon', without: 'cebolla' },
    { line: '1 × Clásica', note: 'Término medio' },
    { line: '3 × Tacos al pastor', without: 'cilantro' },
    { line: '1 × Papas', note: 'Semi doradas' },
    { line: '2 × Hawaiana' },
]

type Ticket = { n: number; stage: 0 | 1 | 2; leaving?: boolean; anim?: 'move' | 'arrive' }

const STEP_MS = 1800 // entre un Enter y el siguiente
const PRESS_MS = 220 // la tecla se ve presionada antes de mover el pedido

const initialTickets: Ticket[] = [
    { n: 41, stage: 2 },
    { n: 42, stage: 1 },
    { n: 43, stage: 0 },
    { n: 44, stage: 0 },
]

const label = (n: number) => `#${String(n).padStart(3, '0')}`

export default function KitchenDemo() {
    const ref = useRef<HTMLDivElement>(null)
    const [tickets, setTickets] = useState(initialTickets)
    // 0: Entrando → Preparando (y entra uno nuevo), 1: Preparando → Listo, 2: Listo → Entregado.
    // Así ninguna columna se queda vacía.
    const [step, setStep] = useState(0)
    const [pressed, setPressed] = useState(false)
    const [playing, setPlaying] = useState(false)

    const from = step
    const next = tickets.find((ticket) => ticket.stage === from && !ticket.leaving)

    const advance = useCallback(() => {
        setTickets((current) => {
            const kept = current.filter((ticket) => !ticket.leaving)
            const target = kept.find((ticket) => ticket.stage === step)
            if (!target) return kept
            const moved = kept.map((ticket): Ticket => {
                if (ticket !== target) return { n: ticket.n, stage: ticket.stage }
                if (ticket.stage === 2) return { ...ticket, leaving: true, anim: undefined }
                return { n: ticket.n, stage: (ticket.stage + 1) as 1 | 2, anim: 'move' }
            })
            if (step !== 0) return moved
            const newest = Math.max(...moved.map((ticket) => ticket.n))
            return [...moved, { n: newest + 1, stage: 0, anim: 'arrive' }]
        })
        setStep((current) => (current + 1) % 3)
    }, [step])

    // Corre solo mientras se ve y si la persona no pidió reducir el movimiento.
    useEffect(() => {
        const node = ref.current
        const media = window.matchMedia('(prefers-reduced-motion: reduce)')
        if (!node || media.matches || typeof IntersectionObserver === 'undefined') return
        const observer = new IntersectionObserver(([entry]) => setPlaying(entry.isIntersecting), {
            threshold: 0.4,
        })
        observer.observe(node)
        return () => observer.disconnect()
    }, [])

    useEffect(() => {
        if (!playing) return
        const press = window.setTimeout(() => setPressed(true), STEP_MS - PRESS_MS)
        const move = window.setTimeout(() => {
            setPressed(false)
            advance()
        }, STEP_MS)
        return () => {
            window.clearTimeout(press)
            window.clearTimeout(move)
        }
    }, [playing, advance])

    const action = next ? `${label(next.n)} · ${stageLabel[from]} → ${stageLabel[from + 1]}` : ''

    return (
        <div
            ref={ref}
            className="home-kitchen overflow-hidden rounded-2xl border border-[#dce5f3] bg-white"
        >
            <div className="grid grid-cols-3 gap-1.5 p-1.5 sm:gap-2 sm:p-2" aria-hidden="true">
                {columns.map((column, index) => {
                    const inColumn = tickets.filter((ticket) => ticket.stage === index)
                    return (
                        <div
                            key={column.title}
                            className={`rounded-xl ${column.surface} p-1.5 sm:p-2`}
                        >
                            <p className="flex items-center gap-1.5 px-0.5 pb-2 pt-1 text-[11px] sm:px-1 font-bold text-[#34425f] sm:text-xs">
                                <span className={`size-1.5 shrink-0 rounded-full ${column.dot}`} />
                                <span className="truncate">{column.title}</span>
                                <span className="ml-auto hidden font-mono font-medium text-[#8996a9] sm:inline">
                                    {inColumn.filter((ticket) => !ticket.leaving).length}
                                </span>
                            </p>
                            <ul className="flex min-h-[169px] flex-col gap-1.5 sm:min-h-[164px] sm:gap-2">
                                {inColumn.map((ticket) => (
                                    <li
                                        key={`${ticket.n}-${ticket.stage}`}
                                        data-anim={ticket.anim}
                                        data-leaving={ticket.leaving ? '' : undefined}
                                        className="home-ticket rounded-lg bg-white px-2 py-2 sm:px-3 sm:py-2.5"
                                    >
                                        <p className="flex items-center justify-between font-mono text-xs font-semibold text-[#12234a] sm:text-[13px]">
                                            {label(ticket.n)}
                                            {ticket.leaving && (
                                                <Check className="size-3.5 text-[#1f7a47]" />
                                            )}
                                        </p>
                                        {ticket.leaving ? (
                                            <p className="mt-0.5 truncate text-[11px] text-[#65738a] sm:text-xs">
                                                Entregado
                                            </p>
                                        ) : (
                                            <TicketItem item={items[ticket.n % items.length]!} />
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )
                })}
            </div>

            <div className="flex items-center gap-3 border-t border-[#eef2f8] px-2 py-2 sm:px-3">
                <p className="hidden shrink-0 text-[11px] font-extrabold uppercase tracking-[.14em] text-[#65738a] sm:block">
                    Próximo
                </p>
                <button
                    type="button"
                    onClick={advance}
                    disabled={!next}
                    data-pressed={pressed ? '' : undefined}
                    aria-label={`Probar Enter: ${action}`}
                    className="home-enter flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl bg-[#12234a] py-1.5 pl-1.5 pr-3.5 text-[13px] font-bold text-white transition-colors hover:bg-[#0b1733] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5] sm:text-sm"
                >
                    <kbd className="shrink-0 rounded-md border border-white/30 bg-white px-1.5 py-0.5 font-sans text-[11px] font-extrabold uppercase tracking-[.06em] text-[#12234a]">
                        Enter
                    </kbd>
                    {next && (
                        <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
                            <span className="tabular-nums">{label(next.n)}</span>
                            <span className="hidden sm:inline">· {stageLabel[from]}</span>
                            <span>→ {stageLabel[from + 1]}</span>
                        </span>
                    )}
                </button>
            </div>
        </div>
    )
}

function TicketItem({ item }: { item: DemoItem }) {
    return (
        <>
            <p className="mt-0.5 truncate text-[11px] text-[#65738a] sm:text-xs">{item.line}</p>
            {item.without && (
                <p className="mt-1 break-words text-[10px] font-extrabold uppercase leading-tight tracking-[.02em] text-[#b42318] sm:text-[11px]">
                    Sin {item.without}
                </p>
            )}
            {item.note && (
                <p className="mt-1 flex min-w-0">
                    <span className="inline-flex min-w-0 items-start gap-1 rounded border border-[#f2b77e] bg-[#fff1e3] px-1 py-px text-[10px] font-extrabold uppercase leading-tight tracking-[.02em] text-[#9a4a05] sm:px-1.5 sm:text-[11px]">
                        <MessageSquare
                            className="mt-px hidden size-3 shrink-0 sm:block"
                            aria-hidden="true"
                        />
                        <span className="min-w-0 break-words">{item.note}</span>
                    </span>
                </p>
            )}
        </>
    )
}
