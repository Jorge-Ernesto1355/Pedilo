'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useMenuImportService } from './menuImportService'
import type { MenuImportPayload } from './menuImport.types'

export function useMenuImport(menuId: string) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const queryClient = useQueryClient()
    const service = useMenuImportService()
    const business = () => {
        if (businessId) return businessId
        if (service.requiresBusiness) throw new Error('No encontramos el negocio del usuario.')
        return 'demo'
    }

    const scan = useMutation({
        mutationFn: ({ photos, signal }: { photos: Blob[]; signal: AbortSignal }) => {
            return service.scanMenuPhotos(business(), menuId, photos, signal)
        },
    })

    const save = useMutation({
        mutationFn: (payload: MenuImportPayload) => {
            return service.importMenuDraft(business(), menuId, payload)
        },
        onSuccess: () => {
            // Menús (conteo de categorías), productos por categoría, estadísticas del catálogo y
            // opciones globales (los extras leídos se guardan ahí).
            for (const queryKey of [
                ['menus'],
                ['products'],
                ['product-catalog'],
                ['product-stats'],
                ['global-option-groups'],
                // Primeros pasos: «Arma tu menú» se completa con los productos importados.
                ['business', 'setup'],
            ])
                void queryClient.invalidateQueries({ queryKey })
        },
    })

    return { scan, save }
}
