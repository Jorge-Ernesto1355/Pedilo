'use client'

import { lazy, Suspense } from 'react'
import { NewRestaurantOrderDrawerSkeleton } from './NewRestaurantOrderDrawerSkeleton'
import type { OrderDrawerTable } from './NewRestaurantOrderDrawer'

const NewRestaurantOrderDrawer = lazy(() =>
    import('./NewRestaurantOrderDrawer').then((module) => ({
        default: module.NewRestaurantOrderDrawer,
    })),
)

export function LazyNewRestaurantOrderDrawer({
    open,
    onClose,
    table,
}: {
    open: boolean
    onClose: () => void
    /** Pedido del mesero para una mesa: entra aceptado a su cuenta. */
    table?: OrderDrawerTable
}) {
    return (
        <Suspense fallback={<NewRestaurantOrderDrawerSkeleton />}>
            <NewRestaurantOrderDrawer open={open} onClose={onClose} table={table} />
        </Suspense>
    )
}
