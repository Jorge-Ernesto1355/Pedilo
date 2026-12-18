'use client'

import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { getMenus } from '@/app/(protected)/create-menu/features/category-management/menuApi'
import {
    getBestSellingProducts,
    getProductStats,
    getProductSummary,
    getProductsPaged,
} from '../../(business)/products/services/productService'
import type {
    ProductAnalyticsParams,
    ProductListParams,
} from '@/app/(protected)/create-menu/features/product-management/productApi'

export function useProductCatalog(params: ProductListParams) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: ['product-catalog', businessId, params],
        queryFn: () => getProductsPaged(businessId as string, params),
        enabled: Boolean(businessId),
        staleTime: 5 * 60 * 1000,
    })
}

export function useProductStats() {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: ['product-stats', businessId],
        queryFn: () => getProductStats(businessId as string),
        enabled: Boolean(businessId),
        staleTime: 5 * 60 * 1000,
    })
}

export function useProductCategories() {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: ['product-categories', businessId],
        queryFn: getMenus,
        enabled: Boolean(businessId),
        staleTime: 5 * 60 * 1000,
    })
}

/**
 * Análisis de productos (más vendidos, más pedidos y resumen) con los mismos filtros. El
 * resumen del servidor ya trae los dos rankings: una sola consulta en vez de tres.
 */
export function useProductAnalytics(params: ProductAnalyticsParams) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: ['product-analytics', 'summary', businessId, params],
        queryFn: () => getProductSummary(businessId as string, params),
        enabled: Boolean(businessId),
        staleTime: 5 * 60 * 1000,
    })
}

export function useBestSellingProducts(params: ProductAnalyticsParams) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: ['product-analytics', 'best-selling', businessId, params],
        queryFn: () => getBestSellingProducts(businessId as string, params),
        enabled: Boolean(businessId),
        staleTime: 5 * 60 * 1000,
    })
}
