import { offlineClear } from './offlineDb'

// Registro del service worker de la comanda sin internet (public/sw.js) y mensajes para él.

/** La página que funciona sin internet. */
export const OFFLINE_ORDERS_PATH = '/dashboard/orders'
const PAGES_CACHE = 'pedilo-pages-v2'

/**
 * Solo en producción: en desarrollo los archivos no llevan huella en el nombre y guardarlos
 * rompería la recarga en caliente.
 */
export function offlineWorkerSupported() {
    return (
        process.env.NODE_ENV === 'production' &&
        typeof window !== 'undefined' &&
        window.isSecureContext &&
        'serviceWorker' in navigator
    )
}

export async function registerOfflineWorker(): Promise<ServiceWorkerRegistration | null> {
    if (process.env.NODE_ENV !== 'production') {
        await removeDevLeftoverWorker()
        return null
    }
    if (!offlineWorkerSupported()) return null
    try {
        await navigator.serviceWorker.register('/sw.js', { scope: '/' })
        return await navigator.serviceWorker.ready
    } catch {
        // Sin service worker la comanda funciona igual con internet; solo no abre sin él.
        return null
    }
}

/**
 * En desarrollo: si quedó instalado el service worker de un build de producción en este mismo
 * origen (p. ej. `next start` en localhost:3000), seguiría sirviendo JS viejo de /_next/static,
 * que en desarrollo no cambia de nombre, y los cambios no se verían. Se quita junto con lo que
 * guardó y se recarga una vez para soltar el control de la página.
 */
async function removeDevLeftoverWorker() {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
    try {
        const registrations = await navigator.serviceWorker.getRegistrations()
        const ours = registrations.filter((registration) =>
            [registration.active, registration.waiting, registration.installing].some((worker) =>
                worker?.scriptURL.endsWith('/sw.js'),
            ),
        )
        if (ours.length === 0) return
        await Promise.all(ours.map((registration) => registration.unregister()))
        if (typeof caches !== 'undefined') {
            const names = await caches.keys()
            await Promise.all(
                names.filter((name) => name.startsWith('pedilo-')).map((name) => caches.delete(name)),
            )
        }
        if (navigator.serviceWorker.controller) window.location.reload()
    } catch {
        // Si no se puede quitar, recargar sin caché (Cmd+Shift+R) lo evita.
    }
}

function post(registration: ServiceWorkerRegistration, message: unknown) {
    const worker = registration.active ?? navigator.serviceWorker.controller
    worker?.postMessage(message)
}

/** Los archivos de la aplicación que esta página ya cargó (JS, CSS, fuentes). */
export function loadedAssetUrls(): string[] {
    const urls = new Set<string>()
    for (const entry of performance.getEntriesByType('resource')) {
        if (entry.name.includes('/_next/static/')) urls.add(entry.name)
    }
    document
        .querySelectorAll<HTMLScriptElement | HTMLLinkElement>(
            'script[src*="/_next/static/"], link[href*="/_next/static/"]',
        )
        .forEach((element) => {
            const url = 'src' in element ? element.src : element.href
            if (url) urls.add(url)
        })
    return [...urls]
}

/**
 * Deja guardado en el dispositivo lo necesario para abrir esta página sin internet. La primera
 * vez, el service worker se instala cuando la página ya cargó: por eso se le pasan los archivos
 * que ya se descargaron y, en Pedidos, la página misma.
 */
export function cacheForOffline(registration: ServiceWorkerRegistration, pathname: string) {
    post(registration, { type: 'cache-assets', urls: loadedAssetUrls() })
    if (pathname === OFFLINE_ORDERS_PATH && !servedByWorker(pathname)) {
        post(registration, { type: 'cache-page', path: OFFLINE_ORDERS_PATH })
    }
}

/**
 * La página se cargó completa a través del service worker, que ya la guardó al servirla. Si se
 * llegó navegando dentro del panel (sin recargar), el service worker no la vio y hay que pedírsela.
 */
function servedByWorker(pathname: string) {
    if (!navigator.serviceWorker.controller) return false
    const [navigation] = performance.getEntriesByType('navigation')
    if (!navigation) return false
    return new URL(navigation.name).pathname === pathname
}

/** Pide al navegador no borrar lo guardado por falta de espacio (sin preguntar al usuario). */
export function requestPersistentStorage() {
    try {
        // Chrome/Edge lo deciden solos; Firefox mostraría un aviso, así que ahí no se pide.
        const chromium = 'userAgentData' in navigator
        if (!chromium || !navigator.storage?.persist) return
        void navigator.storage.persisted().then((persisted) => {
            if (!persisted) void navigator.storage.persist()
        })
    } catch {
        // Opcional.
    }
}

/** Al cerrar sesión: nada de la cuenta se queda guardado en el dispositivo. */
export async function clearOfflineData() {
    try {
        navigator.serviceWorker?.controller?.postMessage({ type: 'clear' })
        if (typeof caches !== 'undefined') await caches.delete(PAGES_CACHE)
    } catch {
        // Sin service worker no hay página guardada.
    }
    await offlineClear()
}
