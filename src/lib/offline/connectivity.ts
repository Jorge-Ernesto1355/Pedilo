import { onlineManager } from '@tanstack/react-query'
import { getBackendUrl } from '@/lib/auth/config'

// ¿Hay internet de verdad? `navigator.onLine` solo dice si hay red: con el WiFi del local
// encendido pero sin servicio del proveedor sigue diciendo que sí. Por eso, cuando una petición
// al servidor se queda sin respuesta, se confirma con una prueba ligera y, mientras falle, se
// repite cada pocos segundos. Las consultas (TanStack) se pausan mientras no haya conexión en vez
// de agotar sus reintentos, y se reanudan solas al volver.

/** Cada cuánto se vuelve a probar mientras no hay conexión. */
export const PROBE_INTERVAL_MS = 8_000
/** Una prueba que tarda más que esto cuenta como sin conexión. */
export const PROBE_TIMEOUT_MS = 5_000

export type ConnectivitySnapshot = {
    /** El navegador tiene red. */
    browserOnline: boolean
    /** Con red, el servidor no contesta ni a la prueba: no hay salida a internet. */
    unreachable: boolean
    /** Desde cuándo no hay conexión (para "Sin conexión desde las 14:32"). */
    offlineSince: number | null
}

let state: ConnectivitySnapshot = {
    browserOnline: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    unreachable: false,
    offlineSince: null,
}
const listeners = new Set<() => void>()
let probeTimer: ReturnType<typeof setTimeout> | null = null
let probing = false
let started = false

export function isOnline(snapshot: ConnectivitySnapshot = state) {
    return snapshot.browserOnline && !snapshot.unreachable
}

function setState(next: Partial<ConnectivitySnapshot>) {
    const wasOnline = isOnline()
    const merged = { ...state, ...next }
    const nowOnline = isOnline(merged)
    merged.offlineSince = nowOnline ? null : (state.offlineSince ?? Date.now())
    state = merged
    if (wasOnline !== nowOnline || next.browserOnline !== undefined) {
        listeners.forEach((listener) => listener())
    }
}

export function subscribeConnectivity(listener: () => void) {
    start()
    listeners.add(listener)
    return () => listeners.delete(listener)
}

export function getConnectivity(): ConnectivitySnapshot {
    return state
}

/** Prueba de conexión: cualquier respuesta del servidor cuenta (aunque sea un error). */
async function probe(fetchImpl: typeof fetch = fetch): Promise<boolean> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
    try {
        // CORS normal: el servidor manda Cross-Origin-Resource-Policy, que bloquea una petición
        // opaca (no-cors) aunque haya internet.
        await fetchImpl(`${getBackendUrl()}/health?ts=${Date.now()}`, {
            method: 'GET',
            mode: 'cors',
            cache: 'no-store',
            credentials: 'omit',
            signal: controller.signal,
        })
        return true
    } catch {
        return false
    } finally {
        clearTimeout(timer)
    }
}

function scheduleProbe(delay: number) {
    if (probeTimer) clearTimeout(probeTimer)
    probeTimer = setTimeout(() => void runProbe(), delay)
}

async function runProbe() {
    if (probing) return
    probing = true
    try {
        // Sin red no tiene caso probar: el evento `online` del navegador avisa cuando vuelva.
        if (!state.browserOnline) return
        const reachable = await probe()
        setState({ unreachable: !reachable })
        if (!reachable) scheduleProbe(PROBE_INTERVAL_MS)
    } finally {
        probing = false
    }
}

/**
 * Una petición al servidor se quedó sin respuesta (no un error del servidor: esos sí responden).
 * Puede ser un parpadeo: se confirma con la prueba antes de declararse sin conexión.
 */
export function reportNetworkFailure() {
    if (typeof window === 'undefined' || !state.browserOnline) return
    if (probing) return
    scheduleProbe(0)
}

/** El servidor respondió: hay conexión. */
export function reportServerResponse() {
    if (!state.unreachable) return
    if (probeTimer) clearTimeout(probeTimer)
    probeTimer = null
    setState({ unreachable: false })
}

function start() {
    if (started || typeof window === 'undefined') return
    started = true
    window.addEventListener('online', () => {
        setState({ browserOnline: true })
        // Volvió la red: se confirma que también hay salida a internet.
        if (state.unreachable) scheduleProbe(0)
    })
    window.addEventListener('offline', () => setState({ browserOnline: false }))
    // TanStack Query pausa consultas y mutaciones sin conexión y las reanuda al volver.
    onlineManager.setEventListener((setOnline) => {
        const update = () => setOnline(isOnline())
        listeners.add(update)
        update()
        return () => {
            listeners.delete(update)
        }
    })
}

/** Arranca la detección (el proveedor de consultas la llama al montarse). */
export function startConnectivity() {
    start()
}

/** Solo pruebas. */
export const __testing = {
    reset() {
        state = { browserOnline: true, unreachable: false, offlineSince: null }
        if (probeTimer) clearTimeout(probeTimer)
        probeTimer = null
        probing = false
    },
    probe,
    setState,
}
