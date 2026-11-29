'use client'

import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, TriangleAlert } from 'lucide-react'
import { Modal } from '@/app/components/ui/Modal'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import type { Order } from '@/src/lib/api/order-types'
import { formatMoney } from '../dashboard-data/formatters'
import { staffMoveTable, type DiningTable, type StaffMoveMode } from './tablesApi'

const PARTY = { min: 1, max: 20 }
/** Pedidos que se pueden mover (los rechazados y cancelados se quedan en el historial). */
const MOVABLE: Order['status'][] = ['PENDING_APPROVAL', 'PENDING', 'PREPARING', 'READY']

type Group = { key: string; dinerSessionId: string | null; label: string; orders: Order[] }

/** Pedidos agrupados por comensal (los del restaurante van aparte). */
function groupOrders(orders: Order[]): Group[] {
    const groups = new Map<string, Group>()
    let diners = 0
    for (const order of orders) {
        const key = order.dinerSessionId ?? 'restaurant'
        if (!groups.has(key)) {
            groups.set(key, {
                key,
                dinerSessionId: order.dinerSessionId ?? null,
                label: order.dinerSessionId
                    ? `Comensal ${++diners} (QR)`
                    : 'Capturados por el restaurante',
                orders: [],
            })
        }
        groups.get(key)!.orders.push(order)
    }
    return [...groups.values()]
}

export type StaffMoveResult = Awaited<ReturnType<typeof staffMoveTable>>

/**
 * "Cambiar de mesa" del mesero: cuenta completa a una mesa libre, unir con la cuenta de una
 * mesa ocupada, o solo algunos pedidos o comensales. Si la mesa destino no alcanza, avisa y solo
 * continúa si el mesero lo confirma.
 */
export function StaffMoveDialog({
    open,
    table,
    tables,
    orders,
    onClose,
    onMoved,
}: {
    open: boolean
    table: DiningTable
    tables: DiningTable[]
    orders: Order[]
    onClose: () => void
    onMoved: (result: StaffMoveResult) => void
}) {
    const client = useQueryClient()
    const [targetId, setTargetId] = useState<string | null>(null)
    const [partial, setPartial] = useState(false)
    const [selectedOrders, setSelectedOrders] = useState<Set<string>>(() => new Set())
    const [selectedDiners, setSelectedDiners] = useState<Set<string>>(() => new Set())
    const [partySize, setPartySize] = useState(2)
    const [force, setForce] = useState(false)
    const [reason, setReason] = useState('')

    const others = tables.filter((item) => item.id !== table.id)
    const target = others.find((item) => item.id === targetId) ?? null
    const movable = useMemo(
        () => orders.filter((order) => MOVABLE.includes(order.status)),
        [orders],
    )
    const groups = useMemo(() => groupOrders(movable), [movable])
    const mode: StaffMoveMode = partial ? 'PARTIAL' : target?.session ? 'MERGE' : 'FULL'
    const overCapacity = Boolean(target && partySize > target.capacity)
    const nothingSelected = partial && selectedOrders.size === 0 && selectedDiners.size === 0

    const move = useMutation({
        mutationFn: () =>
            staffMoveTable(table.id, {
                toTableId: targetId!,
                mode,
                orderIds: partial ? [...selectedOrders] : [],
                dinerSessionIds: partial ? [...selectedDiners] : [],
                partySize,
                force,
                reason: reason.trim() || null,
            }),
        onSuccess: onMoved,
        onSettled: () => {
            void client.invalidateQueries({ queryKey: ['tables'] })
            void client.invalidateQueries({ queryKey: ['table'] })
            void client.invalidateQueries({ queryKey: ['table-history'] })
            void client.invalidateQueries({ queryKey: ['orders'] })
            void client.invalidateQueries({ queryKey: ['table-alerts'] })
        },
    })

    function chooseTarget(id: string) {
        move.reset()
        setTargetId(id)
        setForce(false)
    }

    function toggle(set: Set<string>, id: string, update: (next: Set<string>) => void) {
        const next = new Set(set)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        update(next)
    }

    const confirmLabel = !target
        ? 'Elige la mesa destino'
        : mode === 'MERGE'
          ? `Unir con la cuenta de la mesa ${target.number}`
          : mode === 'FULL'
            ? `Mover la cuenta a la mesa ${target.number}`
            : `Mover lo elegido a la mesa ${target.number}`

    return (
        <Modal
            open={open}
            onClose={onClose}
            closeDisabled={move.isPending}
            title={`Cambiar la mesa ${table.number}`}
            description="Los pedidos conservan su estado; en cocina ya aparecen con la mesa nueva."
            size="lg"
            testId="staff-move-dialog"
            footer={
                <button
                    type="button"
                    data-testid="staff-move-confirm"
                    disabled={
                        !target || nothingSelected || (overCapacity && !force) || move.isPending
                    }
                    onClick={() => move.mutate()}
                    className="inline-flex w-full items-center justify-center rounded-xl bg-[#1E40AF] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#183991] disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {move.isPending ? 'Moviendo…' : confirmLabel}
                </button>
            }
        >
            <div className="space-y-5">
                <section>
                    <h3 className="text-xs font-bold uppercase tracking-[.12em] text-[#53647D]">
                        Mesa destino
                    </h3>
                    {others.length === 0 ? (
                        <p className="mt-2 text-sm text-[#65738A]">No hay otras mesas.</p>
                    ) : (
                        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
                            {others.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    data-testid="staff-move-target"
                                    data-table-number={item.number}
                                    data-occupied={Boolean(item.session)}
                                    aria-pressed={item.id === targetId}
                                    onClick={() => chooseTarget(item.id)}
                                    className={`rounded-xl border px-3 py-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-[#1E40AF]/30 ${
                                        item.id === targetId
                                            ? 'border-[#1E40AF] bg-[#EEF3FF]'
                                            : 'border-[#D7E1EF] bg-white hover:border-[#9EB3D8]'
                                    }`}
                                >
                                    <span className="block font-bold text-[#12234A]">
                                        Mesa {item.number}
                                    </span>
                                    <span className="block text-xs text-[#65738A]">
                                        {item.capacity} pers. · {item.session ? 'Ocupada' : 'Libre'}
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                </section>

                {target && (
                    <section className="space-y-2">
                        <h3 className="text-xs font-bold uppercase tracking-[.12em] text-[#53647D]">
                            Qué se mueve
                        </h3>
                        <label className="flex items-start gap-2 text-sm text-[#243556]">
                            <input
                                type="radio"
                                name="staff-move-mode"
                                data-testid="staff-move-mode-all"
                                checked={!partial}
                                onChange={() => setPartial(false)}
                                className="mt-1"
                            />
                            <span>
                                <strong>
                                    {target.session ? 'Unir las cuentas' : 'Toda la cuenta'}
                                </strong>
                                <span className="block text-xs text-[#65738A]">
                                    {target.session
                                        ? `La cuenta de la mesa ${table.number} (${formatMoney(table.session?.acceptedTotal ?? 0, 'MXN')}) se suma a la de la mesa ${target.number} (${formatMoney(target.session.acceptedTotal, 'MXN')}). La mesa ${table.number} queda libre.`
                                        : `Todos pasan a la mesa ${target.number}; la mesa ${table.number} queda libre.`}
                                </span>
                            </span>
                        </label>
                        <label className="flex items-start gap-2 text-sm text-[#243556]">
                            <input
                                type="radio"
                                name="staff-move-mode"
                                data-testid="staff-move-mode-partial"
                                checked={partial}
                                onChange={() => setPartial(true)}
                                className="mt-1"
                            />
                            <span>
                                <strong>Solo algunos pedidos o comensales</strong>
                                <span className="block text-xs text-[#65738A]">
                                    Lo demás se queda en la mesa {table.number}.
                                </span>
                            </span>
                        </label>
                    </section>
                )}

                {target && partial && (
                    <section data-testid="staff-move-selection" className="space-y-3">
                        {groups.length === 0 && (
                            <p className="text-sm text-[#65738A]">No hay pedidos para mover.</p>
                        )}
                        {groups.map((group) => {
                            const dinerSelected = group.dinerSessionId
                                ? selectedDiners.has(group.dinerSessionId)
                                : false
                            return (
                                <div
                                    key={group.key}
                                    className="rounded-xl border border-[#E3E9F1] p-3"
                                >
                                    {group.dinerSessionId ? (
                                        <label className="flex items-center gap-2 text-sm font-bold text-[#12234A]">
                                            <input
                                                type="checkbox"
                                                data-testid="staff-move-diner"
                                                checked={dinerSelected}
                                                onChange={() =>
                                                    toggle(
                                                        selectedDiners,
                                                        group.dinerSessionId!,
                                                        setSelectedDiners,
                                                    )
                                                }
                                            />
                                            {group.label}
                                            <span className="text-xs font-semibold text-[#8996A9]">
                                                (se va con todos sus pedidos)
                                            </span>
                                        </label>
                                    ) : (
                                        <p className="text-sm font-bold text-[#12234A]">
                                            {group.label}
                                        </p>
                                    )}
                                    <ul className="mt-2 space-y-1.5">
                                        {group.orders.map((order) => (
                                            <li key={order.id}>
                                                <label className="flex items-center gap-2 text-sm text-[#243556]">
                                                    <input
                                                        type="checkbox"
                                                        data-testid="staff-move-order"
                                                        data-order-id={order.id}
                                                        disabled={dinerSelected}
                                                        checked={
                                                            dinerSelected ||
                                                            selectedOrders.has(order.id)
                                                        }
                                                        onChange={() =>
                                                            toggle(
                                                                selectedOrders,
                                                                order.id,
                                                                setSelectedOrders,
                                                            )
                                                        }
                                                    />
                                                    <span className="font-semibold">
                                                        #
                                                        {String(order.orderNumber).padStart(3, '0')}
                                                    </span>
                                                    <span className="min-w-0 flex-1 truncate text-[#53647D]">
                                                        {order.items
                                                            .map(
                                                                (item) =>
                                                                    `${item.quantity}× ${item.productName ?? item.name}`,
                                                            )
                                                            .join(', ')}
                                                    </span>
                                                    <span>{formatMoney(order.total, 'MXN')}</span>
                                                </label>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )
                        })}
                    </section>
                )}

                {target && (
                    <section className="space-y-3">
                        <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-semibold text-[#243556]">
                                ¿Cuántas personas se cambian?
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    aria-label="Una persona menos"
                                    disabled={partySize <= PARTY.min}
                                    onClick={() => {
                                        setForce(false)
                                        setPartySize((value) => Math.max(PARTY.min, value - 1))
                                    }}
                                    className="grid size-10 place-items-center rounded-xl border border-[#D7E1EF] outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]/30 disabled:opacity-40"
                                >
                                    <Minus className="size-4" />
                                </button>
                                <span
                                    data-testid="staff-move-party"
                                    className="w-8 text-center text-lg font-bold"
                                >
                                    {partySize}
                                </span>
                                <button
                                    type="button"
                                    aria-label="Una persona más"
                                    disabled={partySize >= PARTY.max}
                                    onClick={() => {
                                        setForce(false)
                                        setPartySize((value) => Math.min(PARTY.max, value + 1))
                                    }}
                                    className="grid size-10 place-items-center rounded-xl border border-[#D7E1EF] outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]/30 disabled:opacity-40"
                                >
                                    <Plus className="size-4" />
                                </button>
                            </div>
                        </div>
                        {overCapacity && (
                            <div
                                data-testid="staff-move-capacity-warning"
                                className="rounded-xl border border-[#F2D3A8] bg-[#FFF8EC] p-3"
                            >
                                <p className="flex items-start gap-2 text-sm font-semibold text-[#8A4B00]">
                                    <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                                    La mesa {target.number} es para {target.capacity}{' '}
                                    {target.capacity === 1 ? 'persona' : 'personas'} y se cambian{' '}
                                    {partySize}.
                                </p>
                                <label className="mt-2 flex items-center gap-2 pl-6 text-sm text-[#8A4B00]">
                                    <input
                                        type="checkbox"
                                        data-testid="staff-move-force"
                                        checked={force}
                                        onChange={(event) => setForce(event.target.checked)}
                                    />
                                    Cambiar de todos modos
                                </label>
                            </div>
                        )}
                        <label className="block">
                            <span className="mb-1.5 block text-xs font-semibold text-[#65738A]">
                                Motivo (opcional)
                            </span>
                            <input
                                data-testid="staff-move-reason"
                                value={reason}
                                maxLength={200}
                                onChange={(event) => setReason(event.target.value)}
                                placeholder="Ej. Pidieron pasarse a la terraza"
                                className="h-10 w-full rounded-xl border border-[#D7E1EF] px-3 text-sm outline-none focus:border-[#2451C5] focus:ring-2 focus:ring-[#2451C5]/15"
                            />
                        </label>
                    </section>
                )}

                {move.error && (
                    <p
                        role="alert"
                        data-testid="staff-move-error"
                        className="rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                    >
                        {getUserFriendlyError(normalizeApiError(move.error)).description}
                    </p>
                )}
            </div>
        </Modal>
    )
}
