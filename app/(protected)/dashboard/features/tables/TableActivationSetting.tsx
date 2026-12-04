'use client'

import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { useTableSettings } from './useTables'

/**
 * Ajuste opcional "El mesero debe activar la mesa" (apagado por defecto). Encendido, un pedido
 * del QR no abre la cuenta: el mesero la abre con "Abrir cuenta" cuando la mesa está ocupada.
 */
export function TableActivationSetting() {
    const { query, update } = useTableSettings()
    const enabled = query.data?.activationRequired ?? false
    const busy = query.isLoading || update.isPending

    return (
        <section
            aria-labelledby="table-activation-title"
            className="flex flex-col gap-3 rounded-2xl border border-[#DCE5F3] bg-white px-4 py-4 sm:flex-row sm:items-center sm:justify-between"
        >
            <div>
                <h2 id="table-activation-title" className="text-sm font-bold text-[#10224A]">
                    El mesero debe activar la mesa
                </h2>
                <p className="mt-0.5 text-sm text-[#65738A]">
                    {enabled
                        ? 'Los comensales solo pueden pedir cuando abres la cuenta de su mesa.'
                        : 'Apagado: el primer pedido del QR abre la cuenta y la mesa aparece como “Mesa libre: verificar”.'}
                </p>
                {update.error && (
                    <p role="alert" className="mt-1 text-sm text-[#B42318]">
                        {getUserFriendlyError(normalizeApiError(update.error)).description}
                    </p>
                )}
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-labelledby="table-activation-title"
                data-tooltip={
                    enabled
                        ? 'Apágalo para que el primer pedido del QR abra la mesa'
                        : 'Enciéndelo para que el mesero active cada mesa'
                }
                data-testid="table-activation-toggle"
                disabled={busy || query.isError}
                onClick={() => update.mutate({ activationRequired: !enabled })}
                className={`relative h-7 w-12 shrink-0 self-end rounded-full transition outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5] focus-visible:ring-offset-2 disabled:opacity-60 sm:self-auto ${
                    enabled ? 'bg-[#1E40AF]' : 'bg-[#CBD5E4]'
                }`}
            >
                <span
                    aria-hidden="true"
                    className={`absolute top-1 size-5 rounded-full bg-white transition-[left] ${enabled ? 'left-6' : 'left-1'}`}
                />
            </button>
        </section>
    )
}
