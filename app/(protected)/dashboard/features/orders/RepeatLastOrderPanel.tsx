'use client'

import { useEffect, useId, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { LoaderCircle, Search, X } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { getOrders } from '@/src/lib/api/orderApi'
import type { Customer, Order } from '@/src/lib/api/order-types'
import type { PublicMenu } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'
import { useCustomers } from '../customers/useCustomers'
import { repeatOrderLines, type RepeatedLine } from './quickOrder'

export type RepeatedOrder = {
    customer: { name: string; phone: string }
    lines: RepeatedLine[]
    skipped: string[]
    /** Fecha del pedido que se repitió (para el aviso). */
    orderedAt: string | null
}

/** El último pedido no cancelado del cliente (la búsqueda por teléfono puede traer otros). */
async function lastOrderOf(businessId: string, customer: Customer): Promise<Order | null> {
    const response = await getOrders(businessId, { page: 1, limit: 10, search: customer.phone })
    return (
        response.orders
            .filter((order) => order.customerId === customer.id && order.status !== 'CANCELLED')
            .sort(
                (a, b) =>
                    new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime(),
            )[0] ?? null
    )
}

/**
 * «Lo de siempre»: se busca al cliente por nombre o teléfono y su último pedido entra al carrito
 * con los precios de hoy, junto con su nombre y teléfono. Se puede ajustar antes de continuar.
 */
export function RepeatLastOrderPanel({
    menus,
    onRepeat,
    onClose,
}: {
    menus: PublicMenu[]
    onRepeat: (result: RepeatedOrder) => void
    onClose: () => void
}) {
    const queryClient = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    const listId = useId()
    const [term, setTerm] = useState('')
    const [debouncedTerm, setDebouncedTerm] = useState('')
    const [loadingId, setLoadingId] = useState<string | null>(null)
    const [message, setMessage] = useState<string | null>(null)
    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedTerm(term.trim()), 250)
        return () => window.clearTimeout(timer)
    }, [term])
    const searchEnabled = debouncedTerm.length >= 2 && debouncedTerm === term.trim()
    const customers = useCustomers(
        { page: 1, limit: 5, search: debouncedTerm },
        { enabled: searchEnabled },
    )
    const found = searchEnabled ? (customers.data?.customers ?? []) : []
    const waiting =
        term.trim().length >= 2 && (debouncedTerm !== term.trim() || customers.isLoading)

    async function repeat(customer: Customer) {
        if (!businessId || loadingId) return
        setMessage(null)
        setLoadingId(customer.id)
        try {
            const order = await queryClient.fetchQuery({
                queryKey: ['new-order-last-order', businessId, customer.id],
                queryFn: () => lastOrderOf(businessId, customer),
                staleTime: 30_000,
            })
            if (!order) {
                setMessage(`${customer.name} todavía no tiene pedidos para repetir.`)
                return
            }
            const { lines, skipped } = repeatOrderLines(order, menus)
            if (lines.length === 0) {
                setMessage(
                    `Ningún producto del último pedido de ${customer.name} está disponible hoy.`,
                )
                return
            }
            onRepeat({
                customer: { name: customer.name, phone: customer.phone },
                lines,
                skipped,
                orderedAt: order.createdAt ?? null,
            })
        } catch {
            setMessage('No pudimos traer su último pedido. Inténtalo de nuevo.')
        } finally {
            setLoadingId(null)
        }
    }

    return (
        <div
            data-cy="repeat-last-order-panel"
            className="rounded-2xl border border-[#DCE5F3] bg-white p-3 sm:p-4"
        >
            <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-bold text-[#12234A]">
                    Repetir el último pedido de un cliente
                </p>
                <button
                    data-tooltip="Cierra el panel de repetir pedido"
                    type="button"
                    onClick={onClose}
                    aria-label="Cerrar repetir pedido"
                    className="grid size-8 place-items-center rounded-lg text-[#8996A9] transition hover:bg-[#F5F8FC] hover:text-[#12234A]"
                >
                    <X className="size-4" />
                </button>
            </div>
            <label className="mt-2 flex h-11 items-center gap-2 rounded-xl border border-[#D7E1EF] bg-white px-3 focus-within:border-[#2451C5] focus-within:ring-4 focus-within:ring-[#2451C5]/10">
                <Search className="size-4 shrink-0 text-[#8996A9]" aria-hidden="true" />
                <span className="sr-only">Nombre o teléfono del cliente</span>
                <input
                    autoFocus
                    value={term}
                    onChange={(event) => setTerm(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                            event.preventDefault()
                            onClose()
                        }
                        if (event.key === 'Enter' && found[0]) {
                            event.preventDefault()
                            void repeat(found[0])
                        }
                    }}
                    placeholder="Nombre o teléfono del cliente"
                    autoComplete="off"
                    aria-controls={listId}
                    className="min-w-0 flex-1 bg-transparent text-sm text-[#12234A] outline-none placeholder:text-[#8996A9]"
                />
                {waiting && (
                    <LoaderCircle className="size-4 shrink-0 animate-spin text-[#8996A9]" />
                )}
            </label>
            <ul id={listId} className="mt-2 divide-y divide-[#E8EEF6]">
                {found.map((customer) => (
                    <li key={customer.id}>
                        <button
                            type="button"
                            disabled={Boolean(loadingId)}
                            onClick={() => void repeat(customer)}
                            className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-[#F5F8FC] disabled:opacity-60"
                        >
                            <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-[#12234A]">
                                    {customer.name}
                                </span>
                                <span className="block text-xs text-[#65738A]">
                                    {customer.phone} ·{' '}
                                    {customer.orderCount === 1
                                        ? '1 pedido'
                                        : `${customer.orderCount} pedidos`}
                                </span>
                            </span>
                            <span className="shrink-0 text-xs font-bold text-[#2451C5]">
                                {loadingId === customer.id ? (
                                    <LoaderCircle className="size-4 animate-spin" />
                                ) : (
                                    'Repetir'
                                )}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
            {searchEnabled && !customers.isLoading && !customers.isError && found.length === 0 && (
                <p className="mt-2 text-sm text-[#65738A]">
                    No encontramos clientes con «{debouncedTerm}».
                </p>
            )}
            {customers.isError && searchEnabled && (
                <p className="mt-2 text-sm text-[#B42318]">No pudimos buscar clientes.</p>
            )}
            {message && (
                <p role="status" className="mt-2 text-sm text-[#65738A]">
                    {message}
                </p>
            )}
        </div>
    )
}
