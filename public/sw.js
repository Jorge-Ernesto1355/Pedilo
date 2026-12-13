/* Pedilo: la comanda sin internet.
 *
 * Solo hace tres cosas:
 * 1. Guarda los archivos de la aplicación (/_next/static: JS, CSS, fuentes). Su nombre cambia con
 *    cada versión, así que un archivo guardado nunca queda viejo.
 * 2. Guarda la página de Pedidos cada vez que se abre con internet y, sin internet, la sirve
 *    desde el dispositivo (también al recargar).
 * 3. Sin internet, cualquier otra sección del panel muestra un aviso con el camino a Pedidos.
 *
 * Todo lo demás (API, menú público, imágenes de otros sitios) pasa directo a la red.
 */

const VERSION = 'v2'
const STATIC_CACHE = `pedilo-static-${VERSION}`
const PAGES_CACHE = `pedilo-pages-${VERSION}`
/** Páginas que funcionan sin internet (sin parámetros: ?vista=… usa la misma). */
const OFFLINE_PAGES = ['/dashboard/orders']
/** Con internet lento se espera esto antes de usar la copia guardada. */
const NETWORK_TIMEOUT_MS = 8000
/** Archivos guardados como máximo (los más viejos salen primero). */
const STATIC_LIMIT = 500

self.addEventListener('install', () => {
    self.skipWaiting()
})

self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            const keep = new Set([STATIC_CACHE, PAGES_CACHE])
            const names = await caches.keys()
            await Promise.all(
                names
                    .filter((name) => name.startsWith('pedilo-') && !keep.has(name))
                    .map((name) => caches.delete(name)),
            )
            await self.clients.claim()
        })(),
    )
})

self.addEventListener('fetch', (event) => {
    const request = event.request
    if (request.method !== 'GET') return
    const url = new URL(request.url)
    if (url.origin !== self.location.origin) return

    if (url.pathname.startsWith('/_next/static/')) {
        event.respondWith(cacheFirst(request))
        return
    }
    if (request.mode !== 'navigate') return
    if (OFFLINE_PAGES.includes(url.pathname)) {
        event.respondWith(networkFirstPage(request, url.pathname))
        return
    }
    if (url.pathname.startsWith('/dashboard') || url.pathname.startsWith('/create-menu')) {
        event.respondWith(networkOrOfflineNotice(request))
    }
})

self.addEventListener('message', (event) => {
    const data = event.data
    if (!data || typeof data !== 'object') return
    if (data.type === 'cache-assets' && Array.isArray(data.urls)) {
        event.waitUntil(cacheAssets(data.urls))
    } else if (data.type === 'cache-page' && OFFLINE_PAGES.includes(data.path)) {
        event.waitUntil(cachePage(data.path))
    } else if (data.type === 'clear') {
        // Cerrar sesión: la página guardada lleva datos de la cuenta.
        event.waitUntil(caches.delete(PAGES_CACHE))
    }
})

async function cacheFirst(request) {
    const cache = await caches.open(STATIC_CACHE)
    const cached = await cache.match(request)
    if (cached) return cached
    try {
        const response = await fetch(request)
        if (response.ok && response.type === 'basic') {
            await cache.put(request, response.clone())
            void trimStatic(cache)
        }
        return response
    } catch {
        // Sin conexión y sin copia (p. ej. el código de una sección que nunca se abrió): falla
        // como fallaría la red, sin dejar un error sin atrapar en la consola.
        return Response.error()
    }
}

async function trimStatic(cache) {
    const keys = await cache.keys()
    const extra = keys.length - STATIC_LIMIT
    for (let index = 0; index < extra; index += 1) await cache.delete(keys[index])
}

/** Archivos que la página ya cargó antes de que este service worker la controlara. */
async function cacheAssets(urls) {
    const cache = await caches.open(STATIC_CACHE)
    for (const raw of urls.slice(0, STATIC_LIMIT)) {
        try {
            const url = new URL(raw, self.location.origin)
            if (url.origin !== self.location.origin) continue
            if (!url.pathname.startsWith('/_next/static/')) continue
            if (await cache.match(url.href)) continue
            const response = await fetch(url.href)
            if (response.ok) await cache.put(url.href, response)
        } catch {
            // Sin conexión o archivo que ya no existe: se guarda la próxima vez que se use.
        }
    }
    await trimStatic(cache)
}

function isCacheablePage(response) {
    // Una redirección (sesión vencida → login) nunca se guarda como la página.
    return response.ok && response.type === 'basic' && !response.redirected
}

async function cachePage(path) {
    try {
        const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store' })
        if (!isCacheablePage(response)) return
        // La página y su código van juntos: se guardan los archivos que esta versión de la
        // página pide (incluidos los que solo aparecen en sus datos de React), para que al
        // recargar sin internet no falte ninguno.
        const html = await response.clone().text()
        await cacheAssets(staticUrlsIn(html))
        const cache = await caches.open(PAGES_CACHE)
        await cache.put(path, response)
    } catch {
        // Sin conexión: se guarda la próxima vez que se abra.
    }
}

/** Rutas /_next/static/… que aparecen en el HTML (etiquetas y datos de React escapados). */
function staticUrlsIn(html) {
    const urls = new Set()
    const pattern = /(?:\/_next\/)?static\/(?:chunks|css|media)\/[^"'\s\\)<>]+/g
    for (const match of html.matchAll(pattern)) {
        const raw = match[0]
        urls.add(raw.startsWith('/_next/') ? raw : `/_next/${raw}`)
    }
    return [...urls]
}

function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), ms)
        promise.then(
            (value) => {
                clearTimeout(timer)
                resolve(value)
            },
            (error) => {
                clearTimeout(timer)
                reject(error)
            },
        )
    })
}

async function networkFirstPage(request, path) {
    const cache = await caches.open(PAGES_CACHE)
    const cached = await cache.match(path)
    const network = fetch(request)
    try {
        // Sin copia guardada se espera a la red lo que haga falta.
        const response = cached ? await withTimeout(network, NETWORK_TIMEOUT_MS) : await network
        if (isCacheablePage(response)) await cache.put(path, response.clone())
        return response
    } catch {
        if (cached) {
            // La red respondió tarde: la copia se actualiza para la próxima vez.
            network
                .then((response) =>
                    isCacheablePage(response) ? cache.put(path, response) : undefined,
                )
                .catch(() => undefined)
            return cached
        }
        return offlineNotice(false)
    }
}

async function networkOrOfflineNotice(request) {
    try {
        return await fetch(request)
    } catch {
        const cache = await caches.open(PAGES_CACHE)
        const hasOrders = Boolean(await cache.match(OFFLINE_PAGES[0]))
        return offlineNotice(hasOrders)
    }
}

function offlineNotice(hasOrders) {
    const action = hasOrders
        ? '<a href="/dashboard/orders">Ir a Pedidos</a><p class="hint">Ahí puedes ver la comanda y tomar pedidos; se envían solos cuando vuelva el internet.</p>'
        : '<button type="button" onclick="location.reload()">Reintentar</button><p class="hint">Para usar Pedidos sin internet, ábrelo una vez con conexión en este dispositivo.</p>'
    const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sin conexión · Pedilo</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;min-height:100svh;display:grid;place-items:center;background:#F3F7FB;color:#12234A;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px}
  main{max-width:420px;width:100%;background:#fff;border:1px solid #DCE5F3;border-radius:16px;padding:28px}
  .tag{display:inline-block;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#6E4B00;background:#FFF9E8;border:1px solid #F1C46A;border-radius:8px;padding:4px 8px}
  h1{font-size:26px;line-height:1.15;letter-spacing:-.03em;margin:14px 0 8px}
  p{margin:0;color:#52627B}
  a,button{display:flex;align-items:center;justify-content:center;width:100%;min-height:48px;margin-top:22px;border:0;border-radius:12px;background:#1D5BFF;color:#fff;font:700 16px system-ui,-apple-system,"Segoe UI",sans-serif;text-decoration:none;cursor:pointer}
  .hint{margin-top:12px;font-size:14px}
</style>
</head>
<body>
<main>
  <span class="tag">Sin conexión</span>
  <h1>Esta sección necesita internet</h1>
  <p>Se abrirá en cuanto vuelva la conexión.</p>
  ${action}
</main>
</body>
</html>`
    return new Response(html, {
        status: 503,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    })
}
