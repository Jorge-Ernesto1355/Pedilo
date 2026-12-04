'use client'

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Edit3, Percent, RefreshCw, Tag, Trash2, XCircle } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { apiClient } from '@/src/lib/api/client'
import { ApiError, normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { getMenus } from '@/app/(protected)/create-menu/features/category-management/menuApi'
import { DiscountsPanel } from '@/app/(protected)/create-menu/features/discounts/DiscountsPanel'
import { DiscountEditDialog } from './DiscountEditDialog'
import { useCurrentBusiness } from '@/app/(protected)/create-menu/features/business-profile/useCurrentBusiness'
import type { Menu } from '@/app/(protected)/create-menu/features/category-management/menu.types'
import { DiscountsPageSkeleton } from '../../components/DashboardSkeletons'

type Discount = {
    id: string
    name: string
    type: 'PERCENT' | 'FIXED'
    value: number
    scope: 'MENU' | 'PRODUCTS' | 'CATEGORIES'
    status: 'ACTIVE' | 'FINISHED' | 'DELETED' | string
    endsAt: string
    product_ids?: string[]
    category_ids?: string[]
    menu_ids?: string[]
    target_summary?: string
}

const money = (value: number) =>
    value.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' })
const statusCopy: Record<string, string> = {
    ACTIVE: 'Activo',
    FINISHED: 'Finalizado',
    DELETED: 'Eliminado',
    EXPIRED: 'Finalizado',
    SCHEDULED: 'Programado',
    NO_PRODUCTS: 'Sin productos',
}
function targetNames(discount: Discount, menus: Menu[]) {
    const names =
        discount.scope === 'MENU'
            ? menus.filter((menu) => discount.menu_ids?.includes(menu.id)).map((menu) => menu.name)
            : discount.scope === 'CATEGORIES'
              ? menus.flatMap((menu) =>
                    menu.categories
                        .filter((category) => discount.category_ids?.includes(category.id))
                        .map((category) => category.name),
                )
              : menus.flatMap((menu) =>
                    menu.categories.flatMap((category) =>
                        category.products
                            .filter((product) => discount.product_ids?.includes(product.id))
                            .map((product) => product.name),
                    ),
                )
    return [...new Set(names)]
}

export default function DiscountsAdminPage() {
    const storedBusinessId = useAuthStore((state) => state.user?.businessId)
    const currentBusiness = useCurrentBusiness()
    const businessId = storedBusinessId ?? currentBusiness.data?.id
    const client = useQueryClient()
    const [expanded, setExpanded] = useState<string | null>(null)
    const [hoveredTargetId, setHoveredTargetId] = useState<string | null>(null)
    const [notice, setNotice] = useState('')
    const [search, setSearch] = useState('')
    const [typeFilter, setTypeFilter] = useState<'ALL' | 'PERCENT' | 'FIXED'>('ALL')
    const [editingDiscount, setEditingDiscount] = useState<Discount | null>(null)
    const discounts = useQuery({
        queryKey: ['discounts', businessId],
        enabled: Boolean(businessId),
        retry: false,
        queryFn: async () =>
            (await apiClient.get<{ discounts: Discount[] }>(`/businesses/${businessId}/discounts`))
                .data.discounts,
    })
    const menus = useQuery({
        queryKey: ['menus', 'discount-admin', businessId],
        enabled: Boolean(businessId),
        queryFn: getMenus,
    })
    const action = useMutation({
        mutationFn: async ({ id, type }: { id: string; type: 'end' | 'delete' }) => {
            const read = async () =>
                (
                    await apiClient.get<{ discount: Discount }>(
                        `/businesses/${businessId}/discounts/${id}`,
                    )
                ).data.discount
            const current = await read()
            if (current.status === 'DELETED' || (type === 'end' && current.status === 'FINISHED'))
                return current
            if (type === 'end')
                await apiClient.patch(`/businesses/${businessId}/discounts/${id}/end`)
            else await apiClient.delete(`/businesses/${businessId}/discounts/${id}`)
            const confirmed = await read()
            const expected = type === 'end' ? 'FINISHED' : 'DELETED'
            if (confirmed.status !== expected)
                throw new ApiError({
                    message: 'El backend no confirmó el cambio del descuento',
                    code: 'DISCOUNT_OPERATION_NOT_CONFIRMED',
                })
            return confirmed
        },
        retry: (failureCount, error) => {
            const normalized = normalizeApiError(error)
            return failureCount < 2 && (!normalized.status || normalized.status >= 500)
        },
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 4000),
        onSuccess: () => {
            void client.invalidateQueries({ queryKey: ['discounts', businessId] })
            setNotice('Cambios guardados correctamente.')
        },
        onError: (error) => {
            const normalized = normalizeApiError(error)
            setNotice(
                getUserFriendlyError(normalized, {
                    fallback: { title: 'No se pudo actualizar el descuento' },
                }).description,
            )
        },
    })
    const error = discounts.error
        ? getUserFriendlyError(normalizeApiError(discounts.error)).description
        : ''
    const filteredDiscounts = useMemo(
        () =>
            (discounts.data ?? []).filter(
                (discount) =>
                    discount.name.toLowerCase().includes(search.trim().toLowerCase()) &&
                    (typeFilter === 'ALL' || discount.type === typeFilter),
            ),
        [discounts.data, search, typeFilter],
    )

    if (discounts.isLoading) return <DiscountsPageSkeleton />

    return (
        <main className="bg-[#F6F8FC] px-4 py-6 sm:px-8 lg:px-12">
            <div className="mx-auto max-w-6xl space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                            Administración
                        </p>
                        <h1 className="mt-1 text-3xl font-black tracking-[-.04em] text-[#10224A]">
                            Descuentos
                        </h1>
                        <p className="mt-2 text-sm text-[#65738A]">
                            Consulta y administra todas las promociones de tu negocio.
                        </p>
                    </div>
                    <DiscountsPanel
                        businessId={businessId ?? undefined}
                        menus={menus.data as Menu[] | undefined}
                        menusLoading={menus.isLoading}
                        menusError={menus.isError}
                        onRetryMenus={() => void menus.refetch()}
                        onSaved={() => {
                            void client.invalidateQueries({ queryKey: ['discounts', businessId] })
                        }}
                    />
                </div>
                {notice && (
                    <div
                        role="status"
                        className="flex items-center justify-between rounded-xl border border-[#DCE5F3] bg-white px-4 py-3 text-sm text-[#243556]"
                    >
                        {notice}
                        <button
                            data-tooltip="Cierra este mensaje"
                            type="button"
                            aria-label="Cerrar mensaje"
                            onClick={() => setNotice('')}
                        >
                            <XCircle className="size-4" />
                        </button>
                    </div>
                )}
                <div className="flex flex-col gap-3 rounded-2xl border border-[#DCE5F3] bg-white p-4 shadow-[0_8px_25px_rgb(20_48_105_/_0.03)] sm:flex-row sm:items-center">
                    <label className="relative min-w-0 flex-1">
                        <Tag className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8996A9]" />
                        <input
                            data-cy="discount-search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Buscar descuento por nombre"
                            className="h-11 w-full rounded-xl border border-[#C9D7EA] pl-9 pr-3 text-sm outline-none focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10"
                        />
                    </label>
                    <select
                        data-cy="discount-type-filter"
                        value={typeFilter}
                        onChange={(event) => setTypeFilter(event.target.value as typeof typeFilter)}
                        className="h-11 rounded-xl border border-[#C9D7EA] bg-white px-3 text-sm font-medium text-[#243556] outline-none focus:border-[#2451C5]"
                    >
                        <option value="ALL">Todos los descuentos</option>
                        <option value="PERCENT">Porcentaje</option>
                        <option value="FIXED">Monto fijo</option>
                    </select>
                </div>
                {discounts.isError ? (
                    <div
                        role="alert"
                        className="rounded-2xl border border-[#F3C7C3] bg-[#FFF7F6] p-5 text-sm text-[#B42318]"
                    >
                        <p className="font-bold">No pudimos cargar tus descuentos.</p>
                        <p className="mt-1">{error}</p>
                        <button
                            type="button"
                            onClick={() => void discounts.refetch()}
                            className="mt-3 inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 font-bold ring-1 ring-[#F3C7C3]"
                        >
                            <RefreshCw className="size-4" /> Reintentar
                        </button>
                    </div>
                ) : filteredDiscounts.length ? (
                    <div className="space-y-3">
                        {filteredDiscounts.map((discount) => (
                            <article
                                key={discount.id}
                                data-cy="discount-card"
                                data-discount-id={discount.id}
                                className="rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_8px_25px_rgb(20_48_105_/_0.04)]"
                            >
                                <div className="flex flex-wrap items-center gap-4 p-4 sm:p-5">
                                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#FFF3D6] text-[#B87500]">
                                        <Tag className="size-5" />
                                    </span>
                                    <div className="min-w-[180px] flex-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <h2 className="font-bold text-[#10224A]">
                                                {discount.name}
                                            </h2>
                                            <span
                                                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${discount.status === 'ACTIVE' ? 'bg-[#EAF8EF] text-[#16803D]' : discount.status === 'EXPIRED' ? 'bg-[#F1F3F6] text-[#74829A]' : 'bg-[#EAF0FF] text-[#2451C5]'}`}
                                            >
                                                {statusCopy[discount.status] ?? discount.status}
                                            </span>
                                        </div>
                                        <div className="mt-1 text-sm text-[#65738A]">
                                            <span>
                                                {discount.type === 'PERCENT'
                                                    ? `${discount.value}% de descuento`
                                                    : `${money(discount.value)} de descuento`}{' '}
                                                ·{' '}
                                            </span>
                                            <span
                                                data-cy="discount-target-summary"
                                                onMouseEnter={() => setHoveredTargetId(discount.id)}
                                                onMouseLeave={() => setHoveredTargetId(null)}
                                                className="relative inline-flex cursor-help"
                                            >
                                                <span>{discount.target_summary}</span>
                                                {targetNames(discount, menus.data ?? []).length >
                                                    0 && (
                                                    <span
                                                        role="tooltip"
                                                        data-cy="discount-target-popover"
                                                        className={`pointer-events-none absolute bottom-full left-0 z-20 mb-2 w-max max-w-64 rounded-xl border border-[#DCE5F3] bg-white px-3 py-2 text-xs font-semibold text-[#243556] shadow-xl transition ${hoveredTargetId === discount.id ? 'visible opacity-100' : 'invisible opacity-0'}`}
                                                    >
                                                        {targetNames(
                                                            discount,
                                                            menus.data ?? [],
                                                        ).join(' · ')}
                                                    </span>
                                                )}
                                            </span>
                                        </div>
                                        <p className="mt-1 text-xs text-[#8996A9]">
                                            Termina:{' '}
                                            {new Date(discount.endsAt).toLocaleString('es-MX')}
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <button
                                            data-tooltip="Muestra los productos con este descuento"
                                            type="button"
                                            onClick={() =>
                                                setExpanded(
                                                    expanded === discount.id ? null : discount.id,
                                                )
                                            }
                                            className="rounded-xl border border-[#D7E1EF] p-2 text-[#53647D]"
                                            aria-label="Ver productos ligados"
                                        >
                                            <ChevronDown
                                                className={`size-4 transition ${expanded === discount.id ? 'rotate-180' : ''}`}
                                            />
                                        </button>
                                        {discount.status === 'ACTIVE' && (
                                            <button
                                                type="button"
                                                disabled={action.isPending}
                                                onClick={() =>
                                                    action.mutate({ id: discount.id, type: 'end' })
                                                }
                                                className="rounded-xl border border-[#D7E1EF] px-3 py-2 text-xs font-bold text-[#53647D] disabled:cursor-wait disabled:opacity-50"
                                            >
                                                Finalizar
                                            </button>
                                        )}
                                        <button
                                            data-tooltip="Edita este descuento"
                                            type="button"
                                            disabled={
                                                action.isPending || discount.status !== 'ACTIVE'
                                            }
                                            onClick={() => setEditingDiscount(discount)}
                                            className="rounded-xl border border-[#D7E1EF] p-2 text-[#2451C5] disabled:cursor-not-allowed disabled:opacity-40"
                                            aria-label="Editar descuento"
                                        >
                                            <Edit3 className="size-4" />
                                        </button>
                                        <button
                                            data-tooltip="Elimina este descuento"
                                            type="button"
                                            disabled={
                                                action.isPending || discount.status === 'DELETED'
                                            }
                                            onClick={() => {
                                                if (window.confirm('¿Eliminar este descuento?'))
                                                    action.mutate({
                                                        id: discount.id,
                                                        type: 'delete',
                                                    })
                                            }}
                                            className="rounded-xl p-2 text-[#B42318] disabled:cursor-not-allowed disabled:opacity-40"
                                            aria-label="Eliminar descuento"
                                        >
                                            <Trash2 className="size-4" />
                                        </button>
                                    </div>
                                </div>
                                {expanded === discount.id && (
                                    <DiscountCoverage
                                        businessId={businessId ?? undefined}
                                        discountId={discount.id}
                                        discount={discount}
                                    />
                                )}
                            </article>
                        ))}
                    </div>
                ) : (
                    <div className="rounded-2xl border border-dashed border-[#C9D7EA] bg-white p-10 text-center">
                        <Percent className="mx-auto size-8 text-[#2451C5]" />
                        <h2 className="mt-3 font-bold text-[#10224A]">
                            {search || typeFilter !== 'ALL'
                                ? 'No encontramos descuentos'
                                : 'Aún no tienes descuentos'}
                        </h2>
                        <p className="mt-1 text-sm text-[#65738A]">
                            Crea tu primera promoción desde el botón de arriba.
                        </p>
                    </div>
                )}
            </div>
            {editingDiscount && (
                <DiscountEditDialog
                    businessId={businessId ?? undefined}
                    discount={editingDiscount}
                    menus={menus.data ?? []}
                    onClose={() => setEditingDiscount(null)}
                    onSaved={() => {
                        void client.invalidateQueries({ queryKey: ['discounts', businessId] })
                        setNotice('Descuento actualizado correctamente.')
                    }}
                />
            )}
        </main>
    )
}

function DiscountCoverage({
    businessId,
    discountId,
    discount,
}: {
    businessId?: string
    discountId: string
    discount: Discount
}) {
    const coverage = useQuery({
        queryKey: ['discount-products', discountId],
        queryFn: async () =>
            (
                await apiClient.get<{
                    products: Array<{
                        id: string
                        name: string
                        price?: number | string
                        priceOriginal?: number | string
                        priceFinal?: number | string
                        price_original?: number | string
                        price_final?: number | string
                    }>
                }>(`/businesses/${businessId}/discounts/${discountId}/products`)
            ).data.products,
    })
    if (coverage.isLoading)
        return (
            <div className="border-t border-[#E8EEF6] p-4">
                <div className="h-4 w-48 animate-pulse rounded bg-[#E8EEF6]" />
            </div>
        )
    if (coverage.isError)
        return (
            <p className="border-t border-[#E8EEF6] p-4 text-sm text-[#B42318]">
                No pudimos cargar los productos ligados.
            </p>
        )
    return (
        <div className="border-t border-[#E8EEF6] bg-[#FBFCFE] p-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-[.12em] text-[#8996A9]">
                Productos ligados ({coverage.data?.length ?? 0})
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
                {coverage.data?.map((product) => {
                    const original = Number(
                        product.priceOriginal ?? product.price_original ?? product.price ?? 0,
                    )
                    const serverFinal = product.priceFinal ?? product.price_final
                    const final =
                        serverFinal === undefined
                            ? discount.type === 'PERCENT'
                                ? Math.round(original * (100 - discount.value)) / 100
                                : Math.max(0, Math.round((original - discount.value) * 100) / 100)
                            : Number(serverFinal)
                    return (
                        <div
                            key={product.id}
                            className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm"
                        >
                            <span className="min-w-0 truncate text-[#243556]">{product.name}</span>
                            <span className="ml-3 shrink-0 text-right">
                                <span className="block text-xs text-[#8996A9] line-through">
                                    {money(original)}
                                </span>
                                <span className="block font-bold text-[#16803D]">
                                    {money(final)}
                                </span>
                            </span>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
