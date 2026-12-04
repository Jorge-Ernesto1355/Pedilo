'use client'

import { lazy, Suspense, useState } from 'react'
import { NewRestaurantOrderDrawerSkeleton } from './NewRestaurantOrderDrawerSkeleton'
import type { OrderDrawerTable } from './NewRestaurantOrderDrawer'
import type { OrderDraft } from './outbox/orderOutboxStore'

type DrawerModule = typeof import('./NewRestaurantOrderDrawer')

let loadedModule: DrawerModule | null = null
let loading: Promise<DrawerModule> | null = null

/**
 * Descarga el código del panel una sola vez. Lo llama useWarmNewOrder en segundo plano (o al
 * acercarse al botón), así que al abrirlo normalmente ya está listo y no se ve el skeleton.
 */
export function preloadNewRestaurantOrderDrawer(): Promise<DrawerModule> {
    loading ??= import('./NewRestaurantOrderDrawer').then(
        (module) => (loadedModule = module),
        (error: unknown) => {
            // Sin conexión, por ejemplo: el siguiente intento vuelve a descargarlo.
            loading = null
            throw error
        },
    )
    return loading
}

const NewRestaurantOrderDrawer = lazy(() =>
    preloadNewRestaurantOrderDrawer().then((module) => ({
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
    // Ya descargado, se pinta directo, sin pasar por Suspense. Se elige una sola vez para que el
    // panel no se vuelva a montar (y pierda lo capturado) cuando termine la descarga.
    const [Drawer] = useState(() => loadedModule?.NewRestaurantOrderDrawer ?? NewRestaurantOrderDrawer)
    return (
        <Suspense fallback={<NewRestaurantOrderDrawerSkeleton />}>
            <Drawer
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
