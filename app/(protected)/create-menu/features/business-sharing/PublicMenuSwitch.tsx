'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import {
    getOrderingHours,
    orderingHoursQueryKey,
    setPublicMenuEnabled,
    type OrderingHours,
} from '../ordering-hours/orderingHoursApi'

/**
 * Interruptor del menú público, junto a "Copiar enlace". Apagado, los clientes ven el menú
 * pero no pueden pedir (el servidor rechaza el pedido). No toca el horario ni las mesas.
 */
export function PublicMenuSwitch({ className = '' }: { className?: string }) {
    const client = useQueryClient()
    // Misma consulta que el panel de horario: un solo pedido al servidor.
    const hours = useQuery({ queryKey: orderingHoursQueryKey, queryFn: getOrderingHours })
    const update = useMutation({
        mutationFn: setPublicMenuEnabled,
        onSuccess: (next) => client.setQueryData<OrderingHours>(orderingHoursQueryKey, next),
    })
    // Mientras se guarda se muestra ya el valor elegido.
    const enabled = update.isPending
        ? Boolean(update.variables)
        : (hours.data?.publicMenuEnabled ?? true)

    return (
        <div className={`flex items-center gap-2.5 px-1 ${className}`}>
            <span
                id="public-menu-switch-label"
                className={`text-xs font-bold ${enabled ? 'text-[#243556]' : 'text-[#A2560A]'}`}
            >
                {enabled ? 'Menú activo' : 'Menú en pausa'}
            </span>
            <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-labelledby="public-menu-switch-label"
                aria-describedby={enabled ? undefined : 'public-menu-paused-hint'}
                data-tooltip={
                    enabled
                        ? 'Pausa los pedidos de tu menú público'
                        : 'Vuelve a recibir pedidos en tu menú público'
                }
                data-testid="public-menu-toggle"
                disabled={hours.isLoading || hours.isError || update.isPending}
                onClick={() => update.mutate(!enabled)}
                className={`relative h-7 w-12 shrink-0 rounded-full transition outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5] focus-visible:ring-offset-2 disabled:opacity-60 ${
                    enabled ? 'bg-[#1E40AF]' : 'bg-[#CBD5E4]'
                }`}
            >
                <span
                    aria-hidden="true"
                    className={`absolute top-1 size-5 rounded-full bg-white transition-[left] ${enabled ? 'left-6' : 'left-1'}`}
                />
            </button>
            {update.error && (
                <span role="alert" className="text-xs text-[#B42318]">
                    {getUserFriendlyError(normalizeApiError(update.error)).description}
                </span>
            )}
        </div>
    )
}

/** Aclaración bajo la barra de compartir mientras el menú está en pausa. */
export function PublicMenuPausedHint() {
    const hours = useQuery({ queryKey: orderingHoursQueryKey, queryFn: getOrderingHours })
    if (hours.data?.publicMenuEnabled !== false) return null
    return (
        <p
            id="public-menu-paused-hint"
            className="w-full rounded-xl border border-[#F1D9B5] bg-[#FFF9F0] px-3 py-2 text-xs leading-5 text-[#7A3E06]"
        >
            Tus clientes pueden ver el menú, pero no hacer pedidos hasta que lo vuelvas a activar.
        </p>
    )
}
