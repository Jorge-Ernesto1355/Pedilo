import type { QueryClient } from '@tanstack/react-query'

/** Calma que se espera, tras la última orden creada o movida, para recargar las listas. */
export const ORDERS_REFRESH_QUIET_MS = 2_500

const timers = new Map<string, ReturnType<typeof setTimeout>>()

/**
 * La caché ya tiene la orden recién guardada (o movida); recargar en ese instante la lista y los
 * conteos de cada pestaña competiría en el servidor con lo siguiente que haga el personal (p. ej.
 * "Empezar a preparar"). Las listas quedan marcadas como viejas y se recargan UNA vez cuando
 * hay calma, aunque se hayan creado varias órdenes seguidas.
 */
export function scheduleOrdersRefresh(
    client: QueryClient,
    businessId: string,
    quietMs = ORDERS_REFRESH_QUIET_MS,
) {
    void client.invalidateQueries({ queryKey: ['orders', businessId], refetchType: 'none' })
    const previous = timers.get(businessId)
    if (previous) clearTimeout(previous)
    timers.set(
        businessId,
        setTimeout(() => {
            timers.delete(businessId)
            void client.invalidateQueries({ queryKey: ['orders', businessId] })
        }, quietMs),
    )
}
