import { queryOptions } from '@tanstack/react-query'
import { getMostRequestedProducts } from '@/app/(protected)/create-menu/features/product-management/productApi'

/** Con menos productos pedidos hoy se muestran los de la semana: la fila sigue siendo útil. */
const MIN_TODAY = 4
const LIMIT = 8

export type MostOrdered = {
    period: 'today' | 'week'
    productIds: string[]
}

function localDate(date: Date) {
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
}

/** Lo que más se ha pedido hoy (o en los últimos 7 días si hoy aún hay poco), por unidades. */
async function getMostOrdered(businessId: string): Promise<MostOrdered> {
    const now = new Date()
    const today = localDate(now)
    const todayRanking = await getMostRequestedProducts(businessId, {
        from: today,
        to: today,
        limit: LIMIT,
    })
    if (todayRanking.length >= MIN_TODAY)
        return { period: 'today', productIds: todayRanking.map((item) => item.productId) }
    const weekStart = new Date(now)
    weekStart.setDate(weekStart.getDate() - 6)
    const weekRanking = await getMostRequestedProducts(businessId, {
        from: localDate(weekStart),
        to: today,
        limit: LIMIT,
    })
    return weekRanking.length > todayRanking.length
        ? { period: 'week', productIds: weekRanking.map((item) => item.productId) }
        : { period: 'today', productIds: todayRanking.map((item) => item.productId) }
}

export function mostOrderedQueryOptions(businessId: string | null | undefined) {
    return queryOptions({
        queryKey: ['new-order-most-ordered', businessId],
        queryFn: () => getMostOrdered(businessId as string),
        enabled: Boolean(businessId),
        staleTime: 5 * 60 * 1000,
        // Se conserva para capturar sin internet (ver queryPersistence.ts).
        gcTime: Number.POSITIVE_INFINITY,
        // Es un atajo: si falla, la orden se captura igual desde el catálogo.
        retry: false,
    })
}
