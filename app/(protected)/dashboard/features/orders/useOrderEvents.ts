'use client'

import { useEffect, useRef } from 'react'
import { usePathname } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useOrderEventsStore } from '@/store/orderEventsStore'
import { useStockAlertsStore } from '@/store/stockAlertsStore'
import { parseStockAlertEvent } from '../../inventory/stockAlerts'
import { inventoryKey } from '../../inventory/useInventory'
import { getOrder } from '@/src/lib/api/orderApi'
import { ORDER_STATUSES, type Order } from '@/src/lib/api/order-types'
import { reconcileOrderStatusInCache } from './orderStatusSync'
import { scheduleAchievementsRefresh } from '../achievements/useAchievements'
import { waitForOwnOrders } from './ownOrderEcho'
import {
    getOrderSoundPreferenceKey,
    getReconnectDelay,
    OrderEventsHttpError,
    parseDeliveryUpdatedEvent,
    parseNewOrderEvent,
    parseOrderStatusEvent,
    readOrderEventStream,
    parseTablesUpdatedEvent,
} from './services/orderEvents'
import { playOrderSound, stopOrderSound, unlockOrderSound } from './services/orderSound'
import { reportNetworkFailure, reportServerResponse } from '@/src/lib/offline/connectivity'

function isOrder(value: Order, id: string, businessId: string) {
    return (
        value.id === id &&
        (!value.businessId || value.businessId === businessId) &&
        Number.isFinite(value.orderNumber) &&
        (ORDER_STATUSES as readonly string[]).includes(value.status) &&
        Array.isArray(value.items)
    )
}

export function useOrderEvents() {
    const user = useAuthStore((state) => state.user)
    const queryClient = useQueryClient()
    const businessId = user?.businessId ?? null
    const userId = user?.id ?? null
    const pathname = usePathname()
    const pathnameRef = useRef(pathname)

    useEffect(() => {
        pathnameRef.current = pathname
    }, [pathname])

    useEffect(() => {
        const scopeKey = userId && businessId ? `${userId}:${businessId}` : null
        const store = useOrderEventsStore.getState()
        store.resetForScope(scopeKey)
        useStockAlertsStore.getState().resetForScope(scopeKey)
        if (!scopeKey || !businessId) return
        const activeBusinessId = businessId

        try {
            const saved = window.localStorage.getItem(getOrderSoundPreferenceKey(businessId))
            if (saved !== null) useOrderEventsStore.getState().setSoundEnabled(saved === 'true')
        } catch {
            // The stream still works when browser storage is unavailable.
        }

        let disposed = false
        let successfulConnections = 0
        let attempt = 0
        let controller: AbortController | null = null
        const seenIds = new Set<string>()
        const inFlight = new Set<string>()
        const highlightTimers = new Map<string, number>()

        const unlock = () => {
            unlockOrderSound()
            useOrderEventsStore.getState().setSoundUnlocked(true)
        }
        window.addEventListener('pointerdown', unlock, { once: true, passive: true })
        window.addEventListener('keydown', unlock, { once: true })

        async function processOrder(raw: string) {
            const payload = parseNewOrderEvent(raw, activeBusinessId)
            if (!payload || seenIds.has(payload.id) || inFlight.has(payload.id)) return
            seenIds.add(payload.id)
            // Un pedido por QR puede esperar al mesero: refresca las alertas de mesas.
            void queryClient.invalidateQueries({ queryKey: ['table-alerts'] })
            if (seenIds.size > 1000) {
                const oldestId = seenIds.values().next().value
                if (oldestId) seenIds.delete(oldestId)
            }
            inFlight.add(payload.id)
            const fetchController = new AbortController()
            const streamSignal = controller?.signal
            const abortOrderFetch = () => fetchController.abort()
            if (streamSignal?.aborted) abortOrderFetch()
            else streamSignal?.addEventListener('abort', abortOrderFetch, { once: true })
            try {
                // Orden creada en el panel: si fue esta pantalla, ya la tiene (la confirmó su
                // bandeja de envío) y no se vuelve a pedir.
                if (payload.source === 'RESTAURANT') {
                    await waitForOwnOrders(activeBusinessId, fetchController.signal)
                    if (disposed || fetchController.signal.aborted) return
                    const ownOrder = queryClient.getQueryData([
                        'order',
                        userId ?? 'anonymous',
                        activeBusinessId,
                        payload.id,
                    ])
                    if (ownOrder) {
                        scheduleAchievementsRefresh(queryClient)
                        return
                    }
                }
                const order = await getOrder(payload.id, fetchController.signal)
                if (disposed || fetchController.signal.aborted) return
                if (!isOrder(order, payload.id, activeBusinessId)) {
                    void queryClient.invalidateQueries({ queryKey: ['orders', activeBusinessId] })
                    return
                }
                queryClient.setQueryData(
                    ['order', userId ?? 'anonymous', activeBusinessId, order.id],
                    order,
                )
                void queryClient.invalidateQueries({ queryKey: ['orders', activeBusinessId] })
                // Un pedido nuevo puede cruzar una meta (primer pedido, 50 pedidos, $10,000…).
                scheduleAchievementsRefresh(queryClient)
                // The persisted order is authoritative. The event source is a fast
                // filter, while missing/legacy sources remain safe by default.
                const orderSource = order.source ?? payload.source
                if (orderSource !== 'PUBLIC' || payload.source === 'RESTAURANT') return
                const isNew = useOrderEventsStore.getState().recordOrder(order.id, {
                    notify: !pathnameRef.current.startsWith('/dashboard/orders'),
                })
                if (!isNew) return
                if (useOrderEventsStore.getState().soundEnabled) void playOrderSound()
                highlightTimers.set(
                    order.id,
                    window.setTimeout(() => {
                        useOrderEventsStore.getState().clearHighlight(order.id)
                        highlightTimers.delete(order.id)
                    }, 20_000),
                )
            } catch {
                if (!disposed && !fetchController.signal.aborted) {
                    seenIds.delete(payload.id)
                    void queryClient.invalidateQueries({ queryKey: ['orders', activeBusinessId] })
                }
            } finally {
                streamSignal?.removeEventListener('abort', abortOrderFetch)
                inFlight.delete(payload.id)
            }
        }

        function processStatus(raw: string) {
            const event = parseOrderStatusEvent(raw, activeBusinessId)
            if (!event) return
            // Un pedido aceptado o cancelado cambia lo que cuenta como venta.
            scheduleAchievementsRefresh(queryClient)
            void queryClient.invalidateQueries({ queryKey: ['table-alerts'] })
            const result = reconcileOrderStatusInCache(
                queryClient,
                activeBusinessId,
                userId ?? 'anonymous',
                {
                    id: event.id,
                    orderNumber: event.orderNumber,
                    status: event.status,
                    updatedAt: event.updatedAt,
                    statusRevision: event.statusRevision,
                },
            )
            if (!result.previousOrder)
                void queryClient.invalidateQueries({ queryKey: ['orders', activeBusinessId] })
        }

        // La entrega cambió (la tomaron, la liberaron, se entregó…): se vuelve a leer el
        // pedido para mostrar el repartidor y las acciones correctas en la comanda.
        function processDelivery(raw: string) {
            const event = parseDeliveryUpdatedEvent(raw, activeBusinessId)
            if (!event) return
            void queryClient.invalidateQueries({
                queryKey: ['order', userId ?? 'anonymous', activeBusinessId, event.orderId],
            })
            void queryClient.invalidateQueries({ queryKey: ['orders', activeBusinessId] })
        }

        // Servicio en mesa: llamadas, cambios de mesa y solicitudes. Se vuelven a leer las
        // mesas y la comanda (un cambio de mesa cambia la mesa que muestran los pedidos).
        function processTables(raw: string) {
            if (!parseTablesUpdatedEvent(raw, activeBusinessId)) return
            void queryClient.invalidateQueries({ queryKey: ['table-alerts'] })
            void queryClient.invalidateQueries({ queryKey: ['tables'] })
            void queryClient.invalidateQueries({ queryKey: ['table'] })
            void queryClient.invalidateQueries({ queryKey: ['orders', activeBusinessId] })
        }

        function processStockAlert(raw: string) {
            const alert = parseStockAlertEvent(raw, activeBusinessId)
            if (!alert) return
            useStockAlertsStore.getState().pushAlert(alert)
            void queryClient.invalidateQueries({ queryKey: inventoryKey(activeBusinessId) })
        }

        async function connect() {
            while (!disposed) {
                controller = new AbortController()
                useOrderEventsStore
                    .getState()
                    .setConnection(attempt ? 'reconnecting' : 'connecting')
                try {
                    await readOrderEventStream({
                        signal: controller.signal,
                        onOpen: () => {
                            reportServerResponse()
                            const wasReconnect = successfulConnections > 0
                            successfulConnections += 1
                            attempt = 0
                            useOrderEventsStore.getState().setReconnectAttempts(0)
                            useOrderEventsStore.getState().setConnection('connected')
                            if (wasReconnect) {
                                void queryClient.invalidateQueries({
                                    queryKey: ['orders', activeBusinessId],
                                })
                                // Alerts raised while disconnected are not replayed.
                                void queryClient.invalidateQueries({
                                    queryKey: inventoryKey(activeBusinessId),
                                })
                                // Mesas: llamadas, solicitudes por QR y cambios de mesa.
                                void queryClient.invalidateQueries({ queryKey: ['table-alerts'] })
                            }
                        },
                        onOrder: (data) => void processOrder(data),
                        onStatus: processStatus,
                        onDelivery: processDelivery,
                        onTables: processTables,
                        onStockAlert: processStockAlert,
                    })
                } catch (error) {
                    if (disposed || controller.signal.aborted) break
                    if (error instanceof OrderEventsHttpError && error.status === 401) {
                        useAuthStore.getState().clearUser()
                        useOrderEventsStore.getState().setConnection('error', 'La sesión expiró.')
                        window.location.replace('/auth/login')
                        break
                    }
                    if (error instanceof OrderEventsHttpError && error.status === 403) {
                        useOrderEventsStore
                            .getState()
                            .setConnection(
                                'error',
                                'No tienes acceso a las actualizaciones de este negocio.',
                            )
                        break
                    }
                    // Se cortó sin respuesta del servidor: puede ser que se fue el internet. Es lo
                    // primero en enterarse (la comanda no pide nada más mientras tanto).
                    if (!(error instanceof OrderEventsHttpError)) reportNetworkFailure()
                    attempt += 1
                    useOrderEventsStore.getState().setReconnectAttempts(attempt)
                    useOrderEventsStore.getState().setConnection('reconnecting')
                    await new Promise<void>((resolve) => {
                        const timeout = window.setTimeout(resolve, getReconnectDelay(attempt))
                        controller?.signal.addEventListener(
                            'abort',
                            () => {
                                window.clearTimeout(timeout)
                                resolve()
                            },
                            { once: true },
                        )
                    })
                }
            }
        }

        const handleVisibility = () => {
            if (document.visibilityState !== 'visible') return
            // While the stream is connected, events keep the cache current.
            if (useOrderEventsStore.getState().connectionStatus === 'connected') return
            void queryClient.invalidateQueries({ queryKey: ['orders', activeBusinessId] })
        }
        document.addEventListener('visibilitychange', handleVisibility)
        void connect()

        return () => {
            disposed = true
            controller?.abort()
            window.removeEventListener('pointerdown', unlock)
            window.removeEventListener('keydown', unlock)
            document.removeEventListener('visibilitychange', handleVisibility)
            highlightTimers.forEach((timer) => window.clearTimeout(timer))
            highlightTimers.clear()
            stopOrderSound()
            inFlight.clear()
        }
    }, [businessId, queryClient, userId])
}
