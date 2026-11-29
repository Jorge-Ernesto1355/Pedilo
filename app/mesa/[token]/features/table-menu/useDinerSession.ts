'use client'

import { useCallback } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { startDinerSession } from './tableDinerApi'

/** La llave anónima del comensal vive solo en este navegador, una por mesa. */
function storageKey(token: string) {
    return `pedilo:mesa:${token}`
}

function readStoredToken(token: string) {
    try {
        return window.localStorage.getItem(storageKey(token))
    } catch {
        return null
    }
}

export function storeToken(token: string, dinerToken: string) {
    try {
        window.localStorage.setItem(storageKey(token), dinerToken)
    } catch {
        // Sin almacenamiento (modo privado estricto): la sesión dura mientras la página esté abierta.
    }
}

export function dinerSessionQueryKey(token: string) {
    return ['diner-session', token] as const
}

/**
 * Sesión anónima del comensal: el servidor la reutiliza si sigue sirviendo en esta mesa o
 * entrega una nueva (por ejemplo, si la cuenta anterior ya se cerró).
 */
export function useDinerSession(token: string) {
    const client = useQueryClient()
    const query = useQuery({
        queryKey: dinerSessionQueryKey(token),
        queryFn: async () => {
            const session = await startDinerSession(token, readStoredToken(token))
            storeToken(token, session.dinerToken)
            return session
        },
        retry: (count, error) =>
            count < 2 &&
            !(error && typeof error === 'object' && 'status' in error && error.status === 404),
        staleTime: Infinity,
        refetchOnWindowFocus: false,
    })

    /** Pide una sesión nueva (la anterior dejó de servir) y la deja en caché. */
    const renew = useCallback(async () => {
        const session = await startDinerSession(token, null)
        storeToken(token, session.dinerToken)
        client.setQueryData(dinerSessionQueryKey(token), session)
        return session
    }, [client, token])

    return { ...query, renew }
}
