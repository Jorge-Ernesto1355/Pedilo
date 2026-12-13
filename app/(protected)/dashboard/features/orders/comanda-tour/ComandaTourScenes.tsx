'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { ArrowUp, Hand, Search } from 'lucide-react'

/**
 * Escenas del recorrido de la Comanda: una mini Comanda con datos de ejemplo que se repite en
 * bucle. No usa pedidos reales ni llama a la API. Con «reducir movimiento» cada escena se queda
 * quieta en un estado que se entiende sin animación (el resultado, con una pista de lo que pasó).
 */

/** Recorre las fases (duraciones en ms) en bucle; `cycle` sube en cada vuelta. */
function useLoop(durations: number[], staticPhase: number) {
    const reduceMotion = Boolean(useReducedMotion())
    const [state, setState] = useState({ phase: 0, cycle: 0 })
    useEffect(() => {
        if (reduceMotion) return
        const timer = window.setTimeout(
            () =>
                setState(({ phase, cycle }) =>
                    phase === durations.length - 1
                        ? { phase: 0, cycle: cycle + 1 }
                        : { phase: phase + 1, cycle },
                ),
            durations[state.phase],
        )
        return () => window.clearTimeout(timer)
    }, [durations, reduceMotion, state.phase])
    return reduceMotion
        ? { phase: staticPhase, cycle: 0, reduceMotion }
        : { ...state, reduceMotion }
}

const MOVE_SPRING = { type: 'spring', stiffness: 260, damping: 28 } as const

// Mismos nombres y colores que las columnas reales de la Comanda (KitchenBoard).
const COLUMNS = {
    incoming: { title: 'Entrando', dot: 'bg-[#F5A000]', surface: 'bg-[#EEF2F7]' },
    preparing: { title: 'Preparando', dot: 'bg-[#315FE8]', surface: 'bg-[#E4ECFF]' },
    ready: { title: 'Listos', dot: 'bg-[#39A86B]', surface: 'bg-[#EEF2F7]' },
} as const
type Column = keyof typeof COLUMNS

function Stage({ children, label }: { children: ReactNode; label: string }) {
    return (
        <div
            role="img"
            aria-label={label}
            className="relative h-[196px] overflow-hidden rounded-2xl border border-[#E3EAF4] bg-[#F7F9FC] p-2.5 sm:h-[212px] sm:p-3"
        >
            <div aria-hidden="true" className="h-full">
                {children}
            </div>
        </div>
    )
}

function MiniColumn({
    column,
    highlighted = false,
    children,
}: {
    column: Column
    highlighted?: boolean
    children?: ReactNode
}) {
    const meta = COLUMNS[column]
    return (
        <div
            className={`flex min-w-0 flex-col gap-1.5 rounded-xl p-1.5 transition-shadow duration-300 ${meta.surface} ${highlighted ? 'shadow-[inset_0_0_0_2px_#315FE8]' : ''}`}
        >
            <p className="flex items-center gap-1.5 px-0.5 text-[10px] font-extrabold uppercase tracking-[.02em] text-[#53647D] sm:tracking-[.08em]">
                <span className={`size-1.5 shrink-0 rounded-full ${meta.dot}`} />
                <span className="truncate">{meta.title}</span>
            </p>
            {children}
        </div>
    )
}

function MiniTicket({
    number,
    detail,
    lifted = false,
    marked = false,
    children,
}: {
    number: string
    detail: string
    lifted?: boolean
    marked?: boolean
    children?: ReactNode
}) {
    return (
        <motion.div
            animate={{ scale: lifted ? 1.05 : 1, rotate: lifted ? -2 : 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 24 }}
            className={`relative rounded-lg bg-white px-2 py-1.5 ${lifted ? 'z-10 shadow-[0_10px_22px_rgb(18_35_74_/_0.22)]' : 'shadow-[0_1px_2px_rgb(18_35_74_/_0.08)]'} ${marked ? 'ring-2 ring-[#1D5BFF]' : ''}`}
        >
            <p className="font-display text-[13px] font-bold leading-none tracking-[-.02em] text-[#12234A]">
                {number}
            </p>
            <p className="mt-1 truncate text-[10px] font-semibold text-[#65738A]">{detail}</p>
            {children}
        </motion.div>
    )
}

function GhostSlot() {
    return <div className="h-[42px] rounded-lg border-[1.5px] border-dashed border-[#B9C7DC]" />
}

/** Mano que «toma» la tarjeta. */
function Grab({ visible }: { visible: boolean }) {
    return (
        <motion.span
            className="absolute -bottom-2 -right-1.5 grid size-6 place-items-center rounded-full bg-[#12234A] text-white shadow-[0_4px_10px_rgb(18_35_74_/_0.3)]"
            initial={false}
            animate={{ opacity: visible ? 1 : 0, scale: visible ? 1 : 0.6 }}
            transition={{ duration: 0.18 }}
        >
            <Hand className="size-3.5" strokeWidth={2.4} />
        </motion.span>
    )
}

// ---------------------------------------------------------------------------------------------
// 1. Arrastrar a la siguiente columna.

const MOVE_PHASES = [1100, 450, 750, 1500]

export function MoveScene() {
    const { phase, cycle } = useLoop(MOVE_PHASES, 3)
    const moved = phase >= 2
    const lifted = phase === 1 || phase === 2
    const card = (
        <motion.div
            key={cycle}
            layoutId={`tour-move-${cycle}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={MOVE_SPRING}
        >
            <MiniTicket number="#014" detail="Mesa 4 · 3 productos" lifted={lifted}>
                <Grab visible={lifted} />
            </MiniTicket>
        </motion.div>
    )
    return (
        <Stage label="Un pedido se arrastra de Entrando a Preparando">
            <LayoutGroup id="tour-move">
                <div className="grid h-full grid-cols-3 gap-1.5">
                    <MiniColumn column="incoming">
                        {moved ? <GhostSlot /> : card}
                        <MiniTicket number="#015" detail="Para llevar · 1 producto" />
                    </MiniColumn>
                    <MiniColumn column="preparing" highlighted={phase === 2}>
                        <MiniTicket number="#012" detail="Mesa 2 · 2 productos" />
                        {moved && card}
                    </MiniColumn>
                    <MiniColumn column="ready">
                        <MiniTicket number="#009" detail="Mesa 1 · 4 productos" />
                    </MiniColumn>
                </div>
            </LayoutGroup>
        </Stage>
    )
}

// ---------------------------------------------------------------------------------------------
// 2. Reordenar dentro de la columna.

const REORDER_PHASES = [1100, 450, 750, 1500]
const REORDER_TICKETS = [
    { id: 'a', number: '#021', detail: 'Mesa 3 · 2 productos' },
    { id: 'b', number: '#022', detail: 'Para llevar · 1 producto' },
    { id: 'c', number: '#023', detail: 'Mesa 6 · 5 productos' },
]

export function ReorderScene() {
    const { phase, cycle } = useLoop(REORDER_PHASES, 3)
    const reordered = phase >= 2
    const lifted = phase === 1 || phase === 2
    const order = reordered
        ? [REORDER_TICKETS[2], REORDER_TICKETS[0], REORDER_TICKETS[1]]
        : REORDER_TICKETS
    return (
        <Stage label="Un pedido se arrastra hacia arriba dentro de su columna y queda primero">
            <div className="mx-auto grid h-full max-w-[260px] grid-cols-1">
                <MiniColumn column="preparing">
                    <motion.div
                        key={cycle}
                        className="flex flex-col gap-1.5"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                    >
                        {order.map((ticket) => {
                            const moving = ticket.id === 'c'
                            return (
                                <motion.div key={ticket.id} layout transition={MOVE_SPRING}>
                                    <MiniTicket
                                        number={ticket.number}
                                        detail={ticket.detail}
                                        lifted={moving && lifted}
                                    >
                                        {moving && <Grab visible={lifted} />}
                                        {moving && phase === 3 && (
                                            <motion.span
                                                className="absolute right-2 top-1.5 inline-flex items-center gap-0.5 rounded-md bg-[#E4ECFF] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[.06em] text-[#1D4ED8]"
                                                initial={{ opacity: 0, y: 4 }}
                                                animate={{ opacity: 1, y: 0 }}
                                            >
                                                <ArrowUp className="size-2.5" strokeWidth={3} />
                                                Primero
                                            </motion.span>
                                        )}
                                    </MiniTicket>
                                </motion.div>
                            )
                        })}
                    </motion.div>
                </MiniColumn>
            </div>
        </Stage>
    )
}

// ---------------------------------------------------------------------------------------------
// 3. Enter avanza el primer pedido de «Próximos».

const ENTER_PHASES = [1200, 420, 1800]

function Keycap({
    label,
    pressed,
    strong = false,
}: {
    label: string
    pressed: boolean
    strong?: boolean
}) {
    return (
        <motion.span
            className={`inline-grid place-items-center rounded-md border px-1.5 font-mono font-bold ${strong ? 'h-5 border-white/30 bg-white/15 text-[10px] text-white' : 'h-9 min-w-[4.25rem] border-[#C9D7EA] bg-white text-sm text-[#12234A] shadow-[0_3px_0_#C9D7EA]'}`}
            animate={
                pressed
                    ? { y: strong ? 0 : 3, boxShadow: strong ? undefined : '0 0 0 #C9D7EA' }
                    : { y: 0 }
            }
            transition={{ duration: 0.12 }}
        >
            {label}
        </motion.span>
    )
}

export function EnterScene() {
    const { phase, cycle } = useLoop(ENTER_PHASES, 2)
    const moved = phase === 2
    const next = moved ? '#032' : '#031'
    const card = (
        <motion.div
            key={cycle}
            layoutId={`tour-enter-${cycle}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={MOVE_SPRING}
        >
            <MiniTicket number="#031" detail="Mesa 5 · 2 productos" marked={!moved} />
        </motion.div>
    )
    return (
        <Stage label="Al presionar Enter, el primer pedido de Próximos pasa de Entrando a Preparando">
            <LayoutGroup id="tour-enter">
                <div className="flex h-full flex-col gap-1.5">
                    <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5">
                        <MiniColumn column="incoming">
                            {moved ? <GhostSlot /> : card}
                            <MiniTicket
                                number="#032"
                                detail="Para llevar · 3 productos"
                                marked={moved}
                            />
                        </MiniColumn>
                        <MiniColumn column="preparing" highlighted={moved}>
                            <MiniTicket number="#029" detail="Mesa 1 · 1 producto" />
                            {moved && card}
                        </MiniColumn>
                    </div>
                    {/* La barra «Próximos» de la Comanda: anuncia qué moverá el siguiente Enter. */}
                    <div className="flex items-center gap-2 rounded-lg border border-[#DCE5F3] bg-white px-1.5 py-1">
                        <span className="hidden shrink-0 text-[9px] font-extrabold uppercase tracking-[.12em] text-[#8996A9] min-[380px]:inline">
                            Próximos
                        </span>
                        <span className="flex min-w-0 items-center gap-1.5 rounded-md bg-[#12234A] py-0.5 pl-0.5 pr-2 text-[10px] font-bold text-white">
                            <Keycap label="Enter" pressed={phase === 1} strong />
                            <AnimatePresence mode="popLayout" initial={false}>
                                <motion.span
                                    key={next}
                                    className="truncate"
                                    initial={{ opacity: 0, y: 6 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    exit={{ opacity: 0, y: -6 }}
                                >
                                    {next} · Entrando → Preparando
                                </motion.span>
                            </AnimatePresence>
                        </span>
                        <span className="ml-auto shrink-0">
                            <Keycap label="Enter ↵" pressed={phase === 1} />
                        </span>
                    </div>
                </div>
            </LayoutGroup>
        </Stage>
    )
}

// ---------------------------------------------------------------------------------------------
// 4. Productos del menú público en «Nueva orden».

const PRODUCTS_PHASES = [1100, 550, 1800]
const SAMPLE_PRODUCTS = [
    { name: 'Tacos al pastor', price: 85 },
    { name: 'Quesadilla', price: 60 },
    { name: 'Agua de horchata', price: 30 },
    { name: 'Torta ahogada', price: 95 },
]

export function ProductsScene() {
    const { phase, cycle } = useLoop(PRODUCTS_PHASES, 2)
    const pressed = phase === 1
    const added = phase >= 1
    return (
        <Stage label="En Nueva orden aparecen los productos del menú público y uno se agrega al pedido">
            <div className="flex h-full flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                    <p className="font-display text-[13px] font-bold text-[#12234A]">Nueva orden</p>
                    <span className="flex h-6 w-24 items-center gap-1 rounded-full border border-[#DCE5F3] bg-white px-2 text-[9px] text-[#8996A9] sm:w-32">
                        <Search className="size-2.5" />
                        Buscar
                    </span>
                </div>
                <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_88px] gap-1.5 sm:grid-cols-[minmax(0,1fr)_112px]">
                    <div className="grid grid-cols-2 gap-1.5">
                        {SAMPLE_PRODUCTS.map((product, index) => {
                            const target = index === 0
                            return (
                                <div
                                    key={product.name}
                                    className="flex min-w-0 flex-col justify-between rounded-lg border border-[#E3EAF4] bg-white p-1.5"
                                >
                                    <div className="min-w-0">
                                        <p className="truncate text-[10px] font-bold text-[#12234A]">
                                            {product.name}
                                        </p>
                                        <p className="text-[10px] font-semibold text-[#65738A]">
                                            ${product.price}
                                        </p>
                                    </div>
                                    <motion.span
                                        className={`relative mt-1 grid h-5 place-items-center rounded-md text-[9px] font-bold ${target && added ? 'bg-[#1E40AF] text-white' : 'bg-[#EEF3FF] text-[#2451C5]'}`}
                                        animate={{ scale: target && pressed ? 0.92 : 1 }}
                                        transition={{ duration: 0.12 }}
                                    >
                                        {target && added ? '+1' : 'Agregar'}
                                        {target && <Grab visible={pressed} />}
                                    </motion.span>
                                </div>
                            )
                        })}
                    </div>
                    <div className="flex min-w-0 flex-col rounded-lg border border-[#E3EAF4] bg-white p-1.5">
                        <p className="text-[9px] font-extrabold uppercase tracking-[.08em] text-[#53647D]">
                            Tu orden
                        </p>
                        <div className="mt-1 flex-1">
                            <AnimatePresence initial={false}>
                                {phase === 2 && (
                                    <motion.div
                                        key={cycle}
                                        className="rounded-md bg-[#F3F7FB] px-1.5 py-1"
                                        initial={{ opacity: 0, x: -10 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0 }}
                                    >
                                        <p className="truncate text-[10px] font-bold text-[#12234A]">
                                            1 × Tacos al pastor
                                        </p>
                                        <p className="text-[10px] font-semibold text-[#65738A]">
                                            $85
                                        </p>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </div>
                        <p className="flex justify-between border-t border-[#E3EAF4] pt-1 text-[10px] font-bold text-[#12234A]">
                            <span>Total</span>
                            <span>{phase === 2 ? '$85' : '$0'}</span>
                        </p>
                    </div>
                </div>
            </div>
        </Stage>
    )
}

// ---------------------------------------------------------------------------------------------
// 5. Cambiar entre Cocina e Historial (el mismo control que arriba del tablero).

const SWITCH_PHASES = [1800, 1800]

export function SwitchScene() {
    const { phase } = useLoop(SWITCH_PHASES, 1)
    const history = phase === 1
    const options = [
        { value: 'kitchen', label: 'Cocina' },
        { value: 'history', label: 'Historial' },
    ] as const
    return (
        <Stage label="El control Cocina e Historial cambia entre la comanda activa y el historial de pedidos">
            <LayoutGroup id="tour-switch">
                <div className="flex h-full flex-col items-center gap-2">
                    <div className="inline-flex rounded-xl border border-[#D7E1EF] bg-white p-1">
                        {options.map((option) => {
                            const active = (option.value === 'history') === history
                            return (
                                <span
                                    key={option.value}
                                    className={`relative min-h-8 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors duration-200 ${active ? 'text-white' : 'text-[#53647D]'}`}
                                >
                                    {active && (
                                        <motion.span
                                            layoutId="tour-switch-pill"
                                            className="absolute inset-0 rounded-lg bg-[#12234A]"
                                            transition={MOVE_SPRING}
                                        />
                                    )}
                                    <span className="relative">{option.label}</span>
                                </span>
                            )
                        })}
                    </div>
                    <div className="relative min-h-0 w-full flex-1">
                        <AnimatePresence mode="wait" initial={false}>
                            {history ? (
                                <motion.ul
                                    key="history"
                                    className="flex h-full flex-col gap-1.5"
                                    initial={{ opacity: 0, x: 16 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -16 }}
                                    transition={{ duration: 0.22 }}
                                >
                                    {[
                                        ['#008', 'Mesa 2', 'Entregado'],
                                        ['#007', 'Para llevar', 'Entregado'],
                                        ['#006', 'Mesa 5', 'Cancelado'],
                                    ].map(([number, where, status]) => (
                                        <li
                                            key={number}
                                            className="flex items-center justify-between gap-2 rounded-lg border border-[#E3EAF4] bg-white px-2 py-1.5"
                                        >
                                            <span className="min-w-0 truncate text-[11px] font-bold text-[#12234A]">
                                                {number}
                                                <span className="ml-1.5 font-semibold text-[#65738A]">
                                                    {where}
                                                </span>
                                            </span>
                                            <span
                                                className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-[.06em] ${status === 'Entregado' ? 'bg-[#E7F6EE] text-[#1F7A47]' : 'bg-[#FDECEC] text-[#B42318]'}`}
                                            >
                                                {status}
                                            </span>
                                        </li>
                                    ))}
                                </motion.ul>
                            ) : (
                                <motion.div
                                    key="kitchen"
                                    className="grid h-full grid-cols-3 gap-1.5"
                                    initial={{ opacity: 0, x: -16 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: 16 }}
                                    transition={{ duration: 0.22 }}
                                >
                                    <MiniColumn column="incoming">
                                        <MiniTicket number="#015" detail="Mesa 4" />
                                    </MiniColumn>
                                    <MiniColumn column="preparing">
                                        <MiniTicket number="#012" detail="Mesa 2" />
                                    </MiniColumn>
                                    <MiniColumn column="ready">
                                        <MiniTicket number="#009" detail="Mesa 1" />
                                    </MiniColumn>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </div>
            </LayoutGroup>
        </Stage>
    )
}
