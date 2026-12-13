// Número temporal de las órdenes que esperan conexión: T-1, T-2… por negocio y por día, en este
// dispositivo. Sirve para cantarlas en cocina y en caja mientras no tienen número oficial (ese lo
// pone el servidor al recibirlas; dos dispositivos sin conexión no pueden inventarlo sin chocar).

const KEY_PREFIX = 'pedilo:provisional-number:'

type Counter = { day: string; last: number }

function localDay(date: Date) {
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${date.getFullYear()}-${month}-${day}`
}

function read(key: string): Counter | null {
    try {
        const raw = window.localStorage.getItem(key)
        if (!raw) return null
        const value = JSON.parse(raw) as Partial<Counter>
        return typeof value.day === 'string' && Number.isInteger(value.last)
            ? { day: value.day, last: value.last as number }
            : null
    } catch {
        return null
    }
}

/** Siguiente número temporal del día (vuelve a empezar en 1 cada día). */
export function nextProvisionalNumber(businessId: string, now = new Date()): number {
    const key = KEY_PREFIX + businessId
    const today = localDay(now)
    const stored = typeof window === 'undefined' ? null : read(key)
    const next = stored?.day === today ? stored.last + 1 : 1
    try {
        window.localStorage.setItem(key, JSON.stringify({ day: today, last: next }))
    } catch {
        // Sin almacenamiento se repetiría al recargar; el número oficial sigue siendo único.
    }
    return next
}
