'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import { KitchenPageSkeleton } from '../features/orders/kitchen/KitchenSkeleton'
import { OrdersSkeleton } from './DashboardSkeletons'

/**
 * Carga de /dashboard/orders: el skeleton de la vista que se va a abrir. La comanda (Cocina) es
 * la vista por defecto; el historial solo con `?vista=historial` y conexión, con la misma regla
 * que la página. Antes siempre salía el del historial y luego saltaba al de la comanda.
 */
function PickOrdersSkeleton() {
    const searchParams = useSearchParams()
    const { online } = useConnectivity()
    const history = online && searchParams.get('vista') === 'historial'
    return history ? <OrdersSkeleton /> : <KitchenPageSkeleton />
}

// En el HTML del servidor la URL todavía no se puede leer (el skeleton es parte de lo que se
// prerenderiza). Este script corre al leer el HTML, antes de pintar, y marca en su propio
// contenedor qué vista viene; globals.css oculta el otro skeleton. Marca el contenedor y no
// <html>: un atributo extra en <html> no coincide al hidratar. Este contenedor no se hidrata
// (React lo reemplaza por la vista elegida en el cliente).
const MARK_VIEW = `document.currentScript.parentElement.dataset.view=navigator.onLine&&new URLSearchParams(location.search).get('vista')==='historial'?'history':'kitchen'`

function SkeletonForUnknownUrl() {
    return (
        <div className="pedilo-orders-skeleton">
            <script dangerouslySetInnerHTML={{ __html: MARK_VIEW }} />
            <div className="pedilo-orders-skeleton-kitchen">
                <KitchenPageSkeleton />
            </div>
            <div className="pedilo-orders-skeleton-history">
                <OrdersSkeleton />
            </div>
        </div>
    )
}

export function OrdersRouteSkeleton() {
    return (
        <Suspense fallback={<SkeletonForUnknownUrl />}>
            <PickOrdersSkeleton />
        </Suspense>
    )
}
