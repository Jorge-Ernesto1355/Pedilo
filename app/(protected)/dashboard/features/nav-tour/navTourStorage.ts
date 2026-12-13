/**
 * Recorrido por la barra del dashboard: se pide al terminar los primeros pasos y se muestra una
 * sola vez por negocio, en este navegador.
 */

export type NavTourStepId = 'resumen' | 'mesas' | 'pedidos' | 'inventario' | 'mas'

const key = (businessId: string) => `pedilo:nav-tour:${businessId}`

function read(businessId: string) {
    try {
        return window.localStorage.getItem(key(businessId))
    } catch {
        return null
    }
}

function write(businessId: string, value: 'pending' | 'done') {
    try {
        window.localStorage.setItem(key(businessId), value)
    } catch {
        // Sin almacenamiento el recorrido simplemente no se muestra.
    }
}

/** Al terminar la configuración: el siguiente Resumen enseñará la barra. */
export function requestNavTour(businessId: string | null | undefined) {
    if (businessId && read(businessId) !== 'done') write(businessId, 'pending')
}

export function isNavTourPending(businessId: string) {
    return read(businessId) === 'pending'
}

export function finishNavTour(businessId: string) {
    write(businessId, 'done')
}
