'use client'

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getPublicOrderingStatus, type PublicOrdering } from './publicCatalogApi'

/** Cada cuánto se vuelve a preguntar si el restaurante recibe pedidos. */
export const ORDERING_REFRESH_MS = 60 * 1000

export const orderingStatusQueryKey = (businessId: string | undefined) =>
    ['public-ordering-status', businessId] as const

/** El servidor respondió "cerrado" al enviar el pedido (RESTAURANT_CLOSED). */
export type ClosedBySubmit = { message: string | null; at: number }

/**
 * Lo que manda: el "cerrado" que llegó al enviar se respeta hasta que la consulta traiga una
 * respuesta más nueva; si no, la última respuesta del servidor. null = aún no se sabe.
 */
export function effectiveOrdering(
    server: PublicOrdering | null | undefined,
    closedBySubmit: ClosedBySubmit | null,
    serverUpdatedAt: number,
): PublicOrdering | null {
    if (closedBySubmit && serverUpdatedAt <= closedBySubmit.at)
        return {
            acceptingOrders: false,
            open: server?.open ?? false,
            reason: 'CLOSED',
            message: closedBySubmit.message ?? server?.message ?? null,
            closesAt: server?.closesAt ?? null,
            ordersUntil: server?.ordersUntil ?? null,
            nextOpenAt: server?.nextOpenAt ?? null,
        }
    return server ?? null
}

/**
 * Horario del menú público: consulta cada minuto y al volver a la pestaña. Mientras no haya
 * respuesta (o si la consulta falla) se asume abierto: el servidor rechaza el pedido de todos
 * modos y `markClosed` lo refleja sin esperar la siguiente consulta.
 */
export function useOrderingStatus(
    businessId: string | undefined,
    initial?: { ordering?: PublicOrdering; fetchedAt: number },
) {
    const client = useQueryClient()
    const [closedBySubmit, setClosedBySubmit] = useState<ClosedBySubmit | null>(null)
    const query = useQuery({
        queryKey: orderingStatusQueryKey(businessId),
        queryFn: () => getPublicOrderingStatus(businessId as string),
        enabled: Boolean(businessId),
        initialData: initial?.ordering,
        initialDataUpdatedAt: initial?.fetchedAt,
        // La respuesta del servidor sirve al cargar; luego manda el intervalo y el foco.
        staleTime: ORDERING_REFRESH_MS,
        refetchInterval: ORDERING_REFRESH_MS,
        refetchOnWindowFocus: 'always',
        retry: 1,
    })
    const ordering = effectiveOrdering(query.data, closedBySubmit, query.dataUpdatedAt)

    function markClosed(message?: string | null) {
        setClosedBySubmit({ message: message ?? null, at: Date.now() })
        void client.invalidateQueries({ queryKey: orderingStatusQueryKey(businessId) })
    }

    return {
        ordering,
        // Solo un "no" explícito cierra: sin dato (o un servidor previo) se puede pedir.
        acceptingOrders: ordering?.acceptingOrders !== false,
        markClosed,
    }
}
