'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import {
    getBusinessSetup,
    updateBusinessSetupStep,
    type BusinessSetup,
    type OptionalSetupStepId,
} from './setupApi'

export const businessSetupQueryKey = (businessId: string) =>
    ['business', 'setup', businessId] as const

/**
 * Qué le falta al negocio para empezar a vender. Se vuelve a pedir al montar y al regresar a la
 * pestaña: WhatsApp y productos se guardan en otras pantallas y la guía debe reflejarlos.
 */
export function useBusinessSetup() {
    const businessId = useAuthStore((state) => state.user?.businessId)
    return useQuery({
        queryKey: businessSetupQueryKey(businessId ?? 'none'),
        queryFn: getBusinessSetup,
        enabled: Boolean(businessId),
        staleTime: 0,
        refetchOnMount: 'always',
        refetchOnWindowFocus: true,
    })
}

export function useRefreshBusinessSetup() {
    const queryClient = useQueryClient()
    return () => queryClient.invalidateQueries({ queryKey: ['business', 'setup'] })
}

/** Marca un paso opcional (revisar el menú o compartirlo) como hecho u omitido. */
export function useUpdateSetupStep() {
    const businessId = useAuthStore((state) => state.user?.businessId)
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: ({ step, status }: { step: OptionalSetupStepId; status: 'done' | 'skipped' }) =>
            updateBusinessSetupStep(step, status),
        onSuccess: (setup: BusinessSetup) => {
            queryClient.setQueryData(businessSetupQueryKey(businessId ?? 'none'), setup)
        },
    })
}
