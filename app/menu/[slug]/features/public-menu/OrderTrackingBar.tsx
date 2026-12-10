'use client'

import { ChevronRight, X } from 'lucide-react'
import { isTrackingFinished, useOrderTracking, type SavedOrderTracking } from './orderTracking'

const LABEL = {
    REVIEWING: { text: 'En revisión', dot: 'bg-[#E07A12]' },
    ACCEPTED: { text: 'Aceptado', dot: 'bg-[#16803D]' },
    REJECTED: { text: 'No aceptado', dot: 'bg-[#B42318]' },
    CANCELLED: { text: 'Cancelado', dot: 'bg-[#B42318]' },
} as const

/** Después de cerrar la confirmación: el pedido enviado sigue a un toque de distancia. */
export function OrderTrackingBar({
    saved,
    onOpen,
    onDismiss,
}: {
    saved: SavedOrderTracking
    onOpen: () => void
    onDismiss: () => void
}) {
    const tracking = useOrderTracking(saved.token)
    // Llave desconocida para el servidor (pedido de otra base o borrado): no hay qué seguir.
    if (tracking.error && 'status' in tracking.error && tracking.error.status === 404) return null
    const state = tracking.data?.state ?? 'REVIEWING'
    const finished = isTrackingFinished(tracking.data)
    const label = finished
        ? {
              ...LABEL.ACCEPTED,
              text: tracking.data?.fulfillmentType === 'DELIVERY' ? 'Entregado' : 'Listo',
          }
        : LABEL[state]
    const decided = state !== 'REVIEWING'
    return (
        <div className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-stretch overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_18px_48px_-24px_rgb(16_34_74_/_0.45)]">
            <button
                type="button"
                onClick={onOpen}
                data-cy="order-tracking-bar"
                className="flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 text-left"
            >
                <span
                    className={`size-2.5 shrink-0 rounded-full ${label.dot}`}
                    aria-hidden="true"
                />
                <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-[#12234A]">
                        Pedido #{String(saved.orderNumber).padStart(3, '0')} · {label.text}
                    </span>
                    <span
                        className={`block truncate text-xs ${tracking.data?.canRate ? 'font-semibold text-[#2451C5]' : 'text-[#65738A]'}`}
                    >
                        {tracking.data?.canRate
                            ? '¿Cómo estuvo? Toca para calificarlo'
                            : decided
                              ? 'Toca para ver el detalle'
                              : 'El restaurante está revisando tu pedido'}
                    </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-[#8996A9]" aria-hidden="true" />
            </button>
            {decided && (
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label="Ocultar el seguimiento del pedido"
                    className="grid w-12 shrink-0 place-items-center border-l border-[#EEF2F8] text-[#8996A9] hover:text-[#12234A]"
                >
                    <X className="size-4" aria-hidden="true" />
                </button>
            )}
        </div>
    )
}
