import {
    Ban,
    BellRing,
    Bike,
    ChefHat,
    CircleCheck,
    CircleX,
    Hourglass,
    PackageCheck,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { OrderStatus } from '@/src/lib/api/order-types'

// Textos y colores de cada estado de un pedido, compartidos por la comanda y por la tarjeta
// de cuenta de mesa. Es solo presentación: las reglas de cambio de estado viven en el backend.

export type StatusMeta = {
    label: string
    description: string
    actionLabel?: string
    icon: LucideIcon
    badge: string
    dot: string
    panel: string
    button: string
}

export const statusMeta: Record<OrderStatus, StatusMeta> = {
    PENDING: {
        label: 'Pendiente',
        description: 'Orden recibida',
        actionLabel: 'Preparar',
        icon: BellRing,
        badge: 'border-[#F3C56B] bg-[#FFF7D6] text-[#9A6700]',
        dot: 'bg-[#F5A000]',
        panel: 'border-[#F3C56B] bg-[#FFFCF0]',
        button: 'bg-[#F5A000] text-white hover:bg-[#D98900]',
    },
    PREPARING: {
        label: 'En preparación',
        description: 'El restaurante está preparando la orden',
        actionLabel: 'Marcar listo',
        icon: ChefHat,
        badge: 'border-[#B9CDFD] bg-[#EEF3FF] text-[#2451C5]',
        dot: 'bg-[#315FE8]',
        panel: 'border-[#C8D8FF] bg-[#F7F9FF]',
        button: 'bg-[#23814C] text-white hover:bg-[#1D6B3F]',
    },
    READY: {
        label: 'Lista',
        description: 'La orden está lista para entregar',
        icon: CircleCheck,
        badge: 'border-[#B8E2C8] bg-[#EEF8F2] text-[#23794A]',
        dot: 'bg-[#39A86B]',
        panel: 'border-[#B8E2C8] bg-[#F7FCF8]',
        button: 'bg-[#A8E7BF] text-[#17643A] hover:bg-[#8DD9A9]',
    },
    OUT_FOR_DELIVERY: {
        label: 'En camino',
        description: 'El repartidor lleva el pedido al cliente',
        icon: Bike,
        badge: 'border-[#A7DCE0] bg-[#EAF7F8] text-[#0E6E76]',
        dot: 'bg-[#1497A1]',
        panel: 'border-[#A7DCE0] bg-[#F4FBFB]',
        button: 'bg-[#1497A1] text-white hover:bg-[#0E7C86]',
    },
    DELIVERED: {
        label: 'Entregado',
        description: 'El repartidor entregó el pedido',
        icon: PackageCheck,
        badge: 'border-[#B8E2C8] bg-[#F1F8F3] text-[#1D5E3A]',
        dot: 'bg-[#23794A]',
        panel: 'border-[#B8E2C8] bg-[#F7FCF8]',
        button: 'bg-[#23794A] text-white hover:bg-[#1D6B3F]',
    },
    CANCELLED: {
        label: 'Cancelado',
        description: 'La orden fue cancelada',
        icon: CircleX,
        badge: 'border-[#F3C2BD] bg-[#FFF3F1] text-[#B42318]',
        dot: 'bg-[#C94B4B]',
        panel: 'border-[#CBD5E1] bg-[#F2F5F8]',
        button: 'bg-[#94A3B8] text-white hover:bg-[#7C8BA0]',
    },
    PENDING_APPROVAL: {
        label: 'Por aceptar',
        description:
            'Pedido de un cliente (menú público o QR de mesa). No llega a cocina hasta que lo aceptes.',
        icon: Hourglass,
        badge: 'border-[#F2B77E] bg-[#FFF1E3] text-[#9A4A05]',
        dot: 'bg-[#E07A12]',
        panel: 'border-[#F2B77E] bg-[#FFF8F0]',
        button: 'bg-[#23814C] text-white hover:bg-[#1D6B3F]',
    },
    REJECTED: {
        label: 'Rechazado',
        description: 'El pedido fue rechazado: no llegó a cocina y no suma a ventas ni a la cuenta',
        icon: Ban,
        badge: 'border-[#D7E1EF] bg-[#F1F4F8] text-[#53647D]',
        dot: 'bg-[#8996A9]',
        panel: 'border-[#CBD5E1] bg-[#F2F5F8]',
        button: 'bg-[#94A3B8] text-white hover:bg-[#7C8BA0]',
    },
}

export function nextStatus(status: OrderStatus): OrderStatus | null {
    if (status === 'PENDING') return 'PREPARING'
    if (status === 'PREPARING') return 'READY'
    return null
}
