'use client'

import { lazy, Suspense } from 'react'
import { NewRestaurantOrderDrawerSkeleton } from './NewRestaurantOrderDrawerSkeleton'
import type { OrderDrawerTable } from './NewRestaurantOrderDrawer'
import type { OrderDraft } from './outbox/orderOutboxStore'

const NewRestaurantOrderDrawer = lazy(() =>
    import('./NewRestaurantOrderDrawer').then((module) => ({
        default: module.NewRestaurantOrderDrawer,
    })),
)

export function LazyNewRestaurantOrderDrawer({
    open,
    onClose,
    table,
    initialDraft,
    recoveryTitle,
    recoveryNotice,
    onSubmitted,
}: {
    open: boolean
    onClose: () => void
    /** Pedido del mesero para una mesa: entra aceptado a su cuenta. */
    table?: OrderDrawerTable
    /** Orden rechazada que se corrige: se abre con todo lo que se había capturado. */
    initialDraft?: OrderDraft
    /** Encabezado del aviso al corregirla. */
    recoveryTitle?: string
    /** Por qué la rechazó el servidor (se muestra arriba al corregirla). */
    recoveryNotice?: string
    /** La orden corregida ya quedó en la bandeja de envío. */
    onSubmitted?: () => void
}) {
    return (
        <Suspense fallback={<NewRestaurantOrderDrawerSkeleton />}>
            <NewRestaurantOrderDrawer
                open={open}
                onClose={onClose}
                table={table}
                initialDraft={initialDraft}
                recoveryTitle={recoveryTitle}
                recoveryNotice={recoveryNotice}
                onSubmitted={onSubmitted}
            />
        </Suspense>
    )
}
