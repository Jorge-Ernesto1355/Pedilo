import { useOrderOutboxStore } from './outbox/orderOutboxStore'

/** Lo más que se espera a que esta pantalla termine de guardar sus órdenes. */
export const OWN_ORDER_WAIT_MS = 5_000

function savingHere(businessId: string) {
    return Object.values(useOrderOutboxStore.getState().entries).some(
        (entry) => entry.businessId === businessId && entry.status === 'sending',
    )
}

/**
 * El aviso en vivo de una orden creada en el panel también llega a la pantalla que la creó, a
 * veces antes que la respuesta del servidor. Mientras esta pantalla guarda órdenes se espera a
 * que termine: al confirmarse, la orden ya está en la caché y no hace falta pedirla otra vez.
 */
export function waitForOwnOrders(
    businessId: string,
    signal: AbortSignal,
    timeoutMs = OWN_ORDER_WAIT_MS,
): Promise<void> {
    if (signal.aborted || !savingHere(businessId)) return Promise.resolve()
    return new Promise((resolve) => {
        const done = () => {
            clearTimeout(timer)
            unsubscribe()
            signal.removeEventListener('abort', done)
            resolve()
        }
        const timer = setTimeout(done, timeoutMs)
        const unsubscribe = useOrderOutboxStore.subscribe(() => {
            if (!savingHere(businessId)) done()
        })
        signal.addEventListener('abort', done, { once: true })
    })
}
