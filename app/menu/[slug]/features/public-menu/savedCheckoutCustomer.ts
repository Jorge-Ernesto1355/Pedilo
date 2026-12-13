import { isValidPhone } from '@/src/lib/validation/phone'

/**
 * Nombre y teléfono del último pedido, guardados solo en este navegador (localStorage: sobrevive
 * a cerrar la pestaña, a diferencia de sessionStorage, y no sale del dispositivo). Sirve para que
 * el siguiente pedido llegue con los datos listos. Se olvida solo pasado `SAVED_CUSTOMER_TTL_MS`
 * o cuando la persona toca "Borrar mis datos".
 */
export const SAVED_CUSTOMER_KEY = 'pedilo:checkout-customer:v1'
export const SAVED_CUSTOMER_TTL_MS = 180 * 24 * 60 * 60 * 1000
const NAME_MAX_LENGTH = 20

export type SavedCheckoutCustomer = { name: string; phone: string }

export function loadCheckoutCustomer(now = Date.now()): SavedCheckoutCustomer | null {
    try {
        const raw = window.localStorage.getItem(SAVED_CUSTOMER_KEY)
        if (!raw) return null
        const value = JSON.parse(raw) as Partial<{
            name: unknown
            phone: unknown
            savedAt: unknown
        }>
        const name =
            typeof value.name === 'string' ? value.name.trim().slice(0, NAME_MAX_LENGTH) : ''
        const phone = typeof value.phone === 'string' ? value.phone : ''
        const savedAt = typeof value.savedAt === 'number' ? value.savedAt : 0
        // Dañado, viejo o con un teléfono que ya no pasa la validación: se descarta.
        if (!name || !isValidPhone(phone) || now - savedAt > SAVED_CUSTOMER_TTL_MS) {
            window.localStorage.removeItem(SAVED_CUSTOMER_KEY)
            return null
        }
        return { name, phone }
    } catch {
        // Navegación privada o almacenamiento bloqueado: simplemente no hay datos guardados.
        return null
    }
}

export function saveCheckoutCustomer(name: string, phone: string, now = Date.now()) {
    const trimmed = name.trim().slice(0, NAME_MAX_LENGTH)
    if (!trimmed || !isValidPhone(phone)) return
    try {
        window.localStorage.setItem(
            SAVED_CUSTOMER_KEY,
            JSON.stringify({ name: trimmed, phone, savedAt: now }),
        )
    } catch {
        // Sin espacio o bloqueado: el pedido ya se hizo; solo no se recordará.
    }
}

export function clearCheckoutCustomer() {
    try {
        window.localStorage.removeItem(SAVED_CUSTOMER_KEY)
    } catch {
        // Nada que borrar.
    }
}
