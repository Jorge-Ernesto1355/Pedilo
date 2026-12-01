'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import type { Order } from '@/src/lib/api/order-types'
import { buildKitchenColumns, KITCHEN_COLUMNS } from './kitchenRules'

// Cocina sin conexión: avisa si falta internet o si el servidor no responde, y conserva en el
// dispositivo una copia mínima del tablero para poder seguir viéndolo mientras vuelve.

export type KitchenConnection = 'online' | 'offline' | 'unavailable'

function subscribe(onChange: () => void) {
    window.addEventListener('online', onChange)
    window.addEventListener('offline', onChange)
    return () => {
        window.removeEventListener('online', onChange)
        window.removeEventListener('offline', onChange)
    }
}

/** El navegador sabe si perdió la red; en el servidor se asume conectado. */
export function useOnlineStatus() {
    return useSyncExternalStore(
        subscribe,
        () => navigator.onLine,
        () => true,
    )
}

/**
 * Sin red → "Sin internet". Con red pero sin respuesta del servidor (caído, error) →
 * "Servicio no disponible".
 */
export function connectionState(input: { online: boolean; serverFailing: boolean }) {
    if (!input.online) return 'offline' satisfies KitchenConnection
    if (input.serverFailing) return 'unavailable' satisfies KitchenConnection
    return 'online' satisfies KitchenConnection
}

/** Pedidos guardados por etapa: los primeros de cada columna (los que más esperan). */
export const SNAPSHOT_PER_COLUMN = 10
/** Una copia más vieja que esto ya no sirve para cocinar. */
export const SNAPSHOT_MAX_AGE_MS = 12 * 60 * 60 * 1000

export type KitchenSnapshot = { savedAt: number; orders: Order[] }

export function kitchenSnapshotKey(businessId: string) {
    return `pedilo:kitchen-snapshot:${businessId}`
}

/**
 * Solo lo que la cocina necesita para preparar y entregar: sin teléfono, montos, dirección ni
 * datos de pago.
 */
export function trimForSnapshot(order: Order): Order {
    return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        fulfillmentType: order.fulfillmentType,
        table: order.table ?? null,
        customerId: null,
        customerName: order.customerName,
        customerPhone: null,
        notes: order.notes,
        subtotal: 0,
        total: 0,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        handedOverAt: order.handedOverAt ?? null,
        statusHistory: order.statusHistory,
        items: order.items.map((item) => ({
            id: item.id,
            productId: item.productId,
            productName: item.productName ?? item.name,
            quantity: item.quantity,
            options: item.options?.map((option) => ({
                name: option.name,
                groupName: option.groupName,
            })),
            removedIngredients: item.removedIngredients,
        })),
    }
}

export function buildSnapshot(orders: Order[], savedAt: number): KitchenSnapshot {
    const columns = buildKitchenColumns(orders.filter((order) => !order.creationState))
    return {
        savedAt,
        orders: KITCHEN_COLUMNS.flatMap((column) =>
            columns[column].slice(0, SNAPSHOT_PER_COLUMN).map(trimForSnapshot),
        ),
    }
}

export function parseSnapshot(raw: string | null, now: number): KitchenSnapshot | null {
    if (!raw) return null
    try {
        const value = JSON.parse(raw) as Partial<KitchenSnapshot>
        if (typeof value.savedAt !== 'number' || !Array.isArray(value.orders)) return null
        if (now - value.savedAt > SNAPSHOT_MAX_AGE_MS) return null
        const orders = value.orders.filter(
            (order): order is Order =>
                Boolean(order) &&
                typeof order.id === 'string' &&
                Number.isFinite(order.orderNumber) &&
                Array.isArray(order.items) &&
                Array.isArray(order.statusHistory),
        )
        return { savedAt: value.savedAt, orders }
    } catch {
        return null
    }
}

/**
 * Guarda la copia cada vez que el servidor confirma el tablero y devuelve la última copia
 * guardada (leída al abrir el tablero) para cuando no haya conexión.
 */
export function useKitchenSnapshot(
    businessId: string | null | undefined,
    orders: Order[] | undefined,
    confirmedAt: number,
) {
    const [stored, setStored] = useState<KitchenSnapshot | null>(null)

    useEffect(() => {
        if (!businessId) return
        try {
            // Se lee una vez al abrir el tablero (localStorage solo existe en el navegador).
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setStored(
                parseSnapshot(
                    window.localStorage.getItem(kitchenSnapshotKey(businessId)),
                    Date.now(),
                ),
            )
        } catch {
            // Sin almacenamiento no hay copia; el tablero sigue funcionando en línea.
        }
    }, [businessId])

    useEffect(() => {
        if (!businessId || !orders || !confirmedAt) return
        const snapshot = buildSnapshot(orders, confirmedAt)
        try {
            window.localStorage.setItem(kitchenSnapshotKey(businessId), JSON.stringify(snapshot))
        } catch {
            // Almacenamiento lleno o bloqueado: se sigue sin copia.
        }
    }, [businessId, orders, confirmedAt])

    return stored
}
