'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
    createBusinessSettings,
    getBusinessSettings,
    updateBusinessSettings,
} from './businessSettingsApi'
import type { BusinessSettingsInput } from './businessSettings.types'
import { useAuthStore } from '@/store/authStore'

export function useBusinessSettings(enabled: boolean) {
    const queryClient = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    const queryKey = ['business-settings', businessId] as const
    const settings = useQuery({
        queryKey,
        queryFn: getBusinessSettings,
        // Mientras React hidrata, el store aún no tiene al usuario: sin esto se pedían los
        // ajustes con la llave sin negocio y luego otra vez con la buena (dos lecturas).
        enabled: enabled && Boolean(businessId),
        staleTime: 10 * 60 * 1000,
    })

    const create = useMutation({
        mutationFn: (input: BusinessSettingsInput) => createBusinessSettings(input),
        onSuccess: (data) => {
            queryClient.setQueryData(queryKey, data)
            void queryClient.invalidateQueries({ queryKey })
        },
    })

    const update = useMutation({
        mutationFn: (input: BusinessSettingsInput) => updateBusinessSettings(input),
        onSuccess: (data) => {
            queryClient.setQueryData(queryKey, data)
            void queryClient.invalidateQueries({ queryKey })
        },
    })

    return { settings, create, update }
}
