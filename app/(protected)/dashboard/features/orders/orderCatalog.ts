import { queryOptions } from '@tanstack/react-query'
import { apiClient } from '@/src/lib/api/client'
import type {
    PublicCatalog,
    PublicDiscountPrice,
} from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'

/**
 * Catálogo de «Nueva orden». El backend lo sirve desde la misma caché de Redis que el menú
 * público (por slug), con los descuentos vigentes ya calculados: una sola petición, y casi
 * siempre sin tocar la base de datos.
 */
type OwnerOrderCatalogResponse = {
    catalog: PublicCatalog
    discounts: PublicDiscountPrice[]
}

/** Igual que el menú público: cada producto lleva su precio final con descuento. */
function withDiscounts({ catalog, discounts }: OwnerOrderCatalogResponse): PublicCatalog {
    if (discounts.length === 0) return catalog
    const prices = new Map(discounts.map((price) => [price.productId, price]))
    return {
        ...catalog,
        menus: catalog.menus.map((menu) => ({
            ...menu,
            categories: menu.categories.map((category) => ({
                ...category,
                products: category.products.map((product) => ({
                    ...product,
                    ...(prices.get(product.id) ?? {}),
                })),
            })),
        })),
    }
}

export async function getOrderCatalog(): Promise<PublicCatalog> {
    const response = await apiClient.get<OwnerOrderCatalogResponse>(
        '/businesses/mine/order-catalog',
    )
    return withDiscounts(response.data)
}

export function orderCatalogQueryOptions(businessId: string | null | undefined) {
    return queryOptions({
        queryKey: ['restaurant-order-catalog', businessId],
        queryFn: getOrderCatalog,
        enabled: Boolean(businessId),
        // Precargado en segundo plano: se muestra al instante y se revalida al abrir el panel.
        staleTime: 30_000,
        // Nunca se descarta de memoria: sin internet es con lo que se capturan las órdenes (y
        // también queda guardado en el dispositivo, ver queryPersistence.ts).
        gcTime: Number.POSITIVE_INFINITY,
    })
}
