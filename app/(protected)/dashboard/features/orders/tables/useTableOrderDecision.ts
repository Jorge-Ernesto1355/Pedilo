'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { approveTableOrder, rejectTableOrder } from '@/src/lib/api/orderApi'
import {
    friendlyNotificationError,
    notify,
    orderStatusNotification,
} from '@/src/lib/notifications/notify'

/**
 * "Aceptar" y "Rechazar" de pedidos por QR de mesa. Al terminar refresca la comanda, el
 * detalle del pedido y las mesas (sus totales solo cuentan pedidos aceptados).
 */
export function useTableOrderDecision() {
    const client = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    const refresh = () => {
        void client.invalidateQueries({ queryKey: ['orders', businessId] })
        void client.invalidateQueries({ queryKey: ['order'] })
        void client.invalidateQueries({ queryKey: ['tables'] })
        void client.invalidateQueries({ queryKey: ['table-alerts'] })
        void client.invalidateQueries({ queryKey: ['table'] })
    }
    const onError = (error: unknown) => {
        notify.error({
            title: 'No se pudo responder el pedido',
            description: friendlyNotificationError(
                error,
                'Es posible que otra persona ya lo haya respondido. Actualiza e inténtalo de nuevo.',
            ),
        })
        refresh()
    }

    return {
        approve: useMutation({
            mutationFn: (orderId: string) => approveTableOrder(orderId),
            onSuccess: (update) => {
                notify.success({
                    title: 'Pedido aceptado',
                    description: `El pedido #${update.orderNumber} ya está en la comanda.`,
                })
                refresh()
            },
            onError,
        }),
        reject: useMutation({
            mutationFn: ({ orderId, reason }: { orderId: string; reason: string | null }) =>
                rejectTableOrder(orderId, reason),
            onSuccess: (update) => {
                notify.success(orderStatusNotification('REJECTED', update.orderNumber))
                refresh()
            },
            onError,
        }),
    }
}
