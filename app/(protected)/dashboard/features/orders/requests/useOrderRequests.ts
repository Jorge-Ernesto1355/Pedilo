'use client'

import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuthStore } from '@/store/authStore'
import { approveTableOrder, getOrder, rejectTableOrder } from '@/src/lib/api/orderApi'
import type { Order, OrdersResponse } from '@/src/lib/api/order-types'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import { KITCHEN_ORDERS_PARAMS, useOrders } from '../useOrders'
import { decisionFailure, TAKEN_MESSAGE, takenOutcome, type TakenOutcome } from './requestRules'

/** Bandeja de cocina: todas las solicitudes por aceptar, la más antigua primero. */
export const PENDING_REQUESTS_PARAMS = { page: 1, limit: 100, requests: 'pending' } as const

export function usePendingRequests(options: { enabled?: boolean } = {}) {
    // Los avisos en vivo la mantienen al día; el intervalo es la red de seguridad.
    return useOrders(PENDING_REQUESTS_PARAMS, {
        ...options,
        refetchInterval: (query) => (query.state.status === 'error' ? 15_000 : 30_000),
    })
}

export function orderNumberLabel(order: Pick<Order, 'orderNumber'>) {
    return `#${String(order.orderNumber).padStart(3, '0')}`
}

export type DecisionState =
    | { phase: 'accepting' }
    | { phase: 'rejecting' }
    /** Falló la red o el servidor: la solicitud sigue esperando y se puede reintentar. */
    | { phase: 'failed'; action: 'accept' | 'reject'; message: string }
    /** Otra persona (u otra pantalla) la respondió primero. */
    | { phase: 'taken'; outcome: TakenOutcome }

/**
 * Aceptar y rechazar solicitudes. El servidor solo deja pasar la primera decisión (cambio
 * condicionado a "por aceptar"); aquí además se evita mandar dos veces la misma.
 *
 * `onAccepted` corre al aceptar, antes de quitar la tarjeta de la bandeja y sin esperar al
 * servidor: es el momento de tomar su posición para la animación hacia Entrando.
 */
export function useRequestDecisions(options: { onAccepted?: (order: Order) => void } = {}) {
    const client = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    const [states, setStates] = useState<Record<string, DecisionState>>({})
    const inFlight = useRef(new Set<string>())
    /** Respondidas desde esta pantalla (no son "de otra persona" al salir de la lista). */
    const settled = useRef(new Set<string>())
    const onAcceptedRef = useRef(options.onAccepted)
    useEffect(() => {
        onAcceptedRef.current = options.onAccepted
    })

    const setState = useCallback((orderId: string, state: DecisionState | null) => {
        setStates((current) => {
            if (!state) {
                if (!(orderId in current)) return current
                const next = { ...current }
                delete next[orderId]
                return next
            }
            return { ...current, [orderId]: state }
        })
    }, [])

    const refresh = useCallback(() => {
        void client.invalidateQueries({ queryKey: ['orders', businessId] })
        void client.invalidateQueries({ queryKey: ['order'] })
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table-alerts'] })
        void client.invalidateQueries({ queryKey: ['table'] })
    }, [businessId, client])

    /** Sale de la bandeja al instante (la recarga confirma después). */
    const removeFromPending = useCallback(
        (orderId: string) => {
            client
                .getQueriesData<OrdersResponse>({ queryKey: ['orders', businessId] })
                .forEach(([queryKey, data]) => {
                    const params = queryKey[2] as Record<string, unknown> | undefined
                    if (!data || params?.requests !== 'pending') return
                    if (!data.orders.some((order) => order.id === orderId)) return
                    client.setQueryData<OrdersResponse>(queryKey, {
                        ...data,
                        orders: data.orders.filter((order) => order.id !== orderId),
                        total: Math.max(0, data.total - 1),
                    })
                })
        },
        [businessId, client],
    )

    /** Entra a Entrando sin esperar la recarga: la tarjeta puede volar a su lugar. */
    const insertIntoKitchen = useCallback(
        (order: Order) => {
            client.setQueryData<OrdersResponse>(
                ['orders', businessId, KITCHEN_ORDERS_PARAMS],
                (data) =>
                    data && !data.orders.some((item) => item.id === order.id)
                        ? { ...data, orders: [...data.orders, order], total: data.total + 1 }
                        : data,
            )
        },
        [businessId, client],
    )

    /** La respondió alguien más: se averigua qué pasó para decirlo con claridad. */
    const markTaken = useCallback(
        async (order: Order, gone = false) => {
            let outcome: TakenOutcome = 'unknown'
            if (!gone) {
                try {
                    outcome = takenOutcome((await getOrder(order.id)).status)
                } catch {
                    // Sin el detalle, el aviso general sigue siendo cierto.
                }
            }
            setState(order.id, { phase: 'taken', outcome })
            removeFromPending(order.id)
            refresh()
            return outcome
        },
        [refresh, removeFromPending, setState],
    )

    const fail = useCallback(
        async (order: Order, action: 'accept' | 'reject', error: unknown) => {
            const kind = decisionFailure(error)
            if (kind === 'failed') {
                setState(order.id, {
                    phase: 'failed',
                    action,
                    message: friendlyNotificationError(
                        error,
                        'Revisa tu conexión e inténtalo de nuevo. La solicitud sigue esperando.',
                    ),
                })
                return
            }
            const outcome = await markTaken(order, kind === 'gone')
            notify.warning({
                title: `El pedido ${orderNumberLabel(order)} ya fue respondido`,
                description:
                    outcome === 'unknown'
                        ? 'Solo cuenta la primera respuesta. Revisa el historial para ver cuál fue.'
                        : `${TAKEN_MESSAGE[outcome]} Solo cuenta la primera respuesta.`,
            })
        },
        [markTaken, setState],
    )

    /** Quita el pedido de Entrando (aceptación optimista que el servidor no confirmó). */
    const removeFromKitchen = useCallback(
        (orderId: string) => {
            client.setQueryData<OrdersResponse>(
                ['orders', businessId, KITCHEN_ORDERS_PARAMS],
                (data) =>
                    data?.orders.some((item) => item.id === orderId)
                        ? {
                              ...data,
                              orders: data.orders.filter((item) => item.id !== orderId),
                              total: Math.max(0, data.total - 1),
                          }
                        : data,
            )
        },
        [businessId, client],
    )

    /** Devuelve la solicitud a la bandeja (la lista se ordena al mostrarla). */
    const restoreToPending = useCallback(
        (order: Order) => {
            client
                .getQueriesData<OrdersResponse>({ queryKey: ['orders', businessId] })
                .forEach(([queryKey, data]) => {
                    const params = queryKey[2] as Record<string, unknown> | undefined
                    if (!data || params?.requests !== 'pending') return
                    if (data.orders.some((item) => item.id === order.id)) return
                    client.setQueryData<OrdersResponse>(queryKey, {
                        ...data,
                        orders: [...data.orders, order],
                        total: data.total + 1,
                    })
                })
        },
        [businessId, client],
    )

    /**
     * Optimista: el pedido sale de la bandeja y entra al final de Entrando al instante (con la
     * animación); el servidor confirma después. Si falla, regresa a la bandeja con el error.
     */
    const accept = useCallback(
        async (order: Order) => {
            if (inFlight.current.has(order.id)) return false
            inFlight.current.add(order.id)
            // Mientras dura, la bandeja la oculta aunque una recarga la traiga aún pendiente.
            setState(order.id, { phase: 'accepting' })
            const at = new Date().toISOString()
            const accepted: Order = {
                ...order,
                status: 'PENDING',
                approvedAt: at,
                updatedAt: at,
                statusHistory: [...order.statusHistory, { status: 'PENDING', createdAt: at }],
            }
            // Que una recarga en curso no pise el cambio optimista.
            void client.cancelQueries({ queryKey: ['orders', businessId] })
            onAcceptedRef.current?.(accepted)
            removeFromPending(order.id)
            insertIntoKitchen(accepted)
            // Sin aviso de éxito: la tarjeta volando a Entrando ya lo dice.
            try {
                const update = await approveTableOrder(order.id)
                settled.current.add(order.id)
                client.setQueryData<OrdersResponse>(
                    ['orders', businessId, KITCHEN_ORDERS_PARAMS],
                    (data) =>
                        data && {
                            ...data,
                            orders: data.orders.map((item) =>
                                item.id === order.id
                                    ? {
                                          ...item,
                                          updatedAt: update.updatedAt ?? item.updatedAt,
                                          statusRevision: update.statusRevision,
                                      }
                                    : item,
                            ),
                        },
                )
                setState(order.id, null)
                refresh()
                return true
            } catch (error) {
                removeFromKitchen(order.id)
                restoreToPending(order)
                if (decisionFailure(error) === 'failed')
                    notify.error({
                        title: `No se pudo aceptar el pedido ${orderNumberLabel(order)}`,
                        description: 'Regresó a solicitudes. Revisa tu conexión y reintenta.',
                    })
                await fail(order, 'accept', error)
                return false
            } finally {
                inFlight.current.delete(order.id)
            }
        },
        [
            businessId,
            client,
            fail,
            insertIntoKitchen,
            refresh,
            removeFromKitchen,
            removeFromPending,
            restoreToPending,
            setState,
        ],
    )

    const reject = useCallback(
        async (order: Order, reason: string) => {
            if (inFlight.current.has(order.id)) return false
            inFlight.current.add(order.id)
            setState(order.id, { phase: 'rejecting' })
            try {
                await rejectTableOrder(order.id, reason)
                settled.current.add(order.id)
                removeFromPending(order.id)
                setState(order.id, null)
                notify.success({
                    title: `Pedido ${orderNumberLabel(order)} rechazado`,
                    description: 'El cliente verá el motivo en la pantalla de su pedido.',
                })
                refresh()
                return true
            } catch (error) {
                await fail(order, 'reject', error)
                return false
            } finally {
                inFlight.current.delete(order.id)
            }
        },
        [fail, refresh, removeFromPending, setState],
    )

    const isSettled = useCallback(
        (orderId: string) => inFlight.current.has(orderId) || settled.current.has(orderId),
        [],
    )

    return {
        states,
        accept,
        reject,
        markTaken,
        isSettled,
        clear: useCallback((orderId: string) => setState(orderId, null), [setState]),
    }
}
