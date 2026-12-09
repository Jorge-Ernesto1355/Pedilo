'use client'

import { Package } from 'lucide-react'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { useQueryClient } from '@tanstack/react-query'
import { useBusinessSettings } from '../business-settings/useBusinessSettings'

/** ¿El negocio cobra desechables? Los campos de precio solo se muestran si está encendido. */
export function usePackagingEnabled() {
    const { settings } = useBusinessSettings(true)
    return settings.data?.packagingEnabled ?? false
}

/**
 * Interruptor "Cobrar desechables para llevar". Encendido, cada categoría (y si hace falta cada
 * producto) define su desechable por pieza; en mesa nunca se cobra.
 */
export function PackagingSetting() {
    const queryClient = useQueryClient()
    const { settings, update } = useBusinessSettings(true)
    const enabled = settings.data?.packagingEnabled ?? false
    const busy = settings.isLoading || update.isPending

    return (
        <section
            aria-labelledby="packaging-setting-title"
            className="mb-5 flex items-start gap-3 rounded-2xl border border-[#E8EEF6] bg-[#FBFCFE] px-4 py-3.5"
        >
            <span
                aria-hidden="true"
                className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-[#FFF1DC] text-[#8A4300]"
            >
                <Package className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
                <h3 id="packaging-setting-title" className="text-sm font-bold text-[#10224A]">
                    Cobrar desechables para llevar
                </h3>
                <p className="mt-0.5 text-[13px] leading-5 text-[#65738A]">
                    {enabled
                        ? 'Pon el costo por pieza en cada categoría. Se suma en pedidos para llevar y a domicilio; en mesa nunca.'
                        : 'Apagado: ningún pedido cobra desechable.'}
                </p>
                {update.error && (
                    <p role="alert" className="mt-1 text-[13px] text-[#B42318]">
                        {getUserFriendlyError(normalizeApiError(update.error)).description}
                    </p>
                )}
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-labelledby="packaging-setting-title"
                data-tooltip={
                    enabled ? 'Deja de cobrar desechables' : 'Cobra desechables para llevar'
                }
                data-testid="packaging-toggle"
                disabled={busy || settings.isError}
                onClick={() =>
                    update.mutate(
                        { packagingEnabled: !enabled },
                        {
                            // Nueva orden lee el desechable del catálogo: que lo vea al momento.
                            onSuccess: () =>
                                void queryClient.invalidateQueries({
                                    queryKey: ['restaurant-order-catalog'],
                                }),
                        },
                    )
                }
                className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5] focus-visible:ring-offset-2 disabled:opacity-60 ${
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

/** "8.50" → 8.5 · "" → null (sin cobro / heredar). Undefined si no es un monto válido. */
export function parsePackagingInput(value: string): number | null | undefined {
    const clean = value.trim().replace(',', '.')
    if (clean === '') return null
    if (!/^\d{1,5}(\.\d{1,2})?$/.test(clean)) return undefined
    return Number(clean)
}

/** Campo de monto para el desechable por pieza (pesos). */
export function PackagingPriceInput({
    id,
    value,
    onChange,
    placeholder = '0.00',
    disabled,
}: {
    id: string
    value: string
    onChange: (value: string) => void
    placeholder?: string
    disabled?: boolean
}) {
    return (
        <div className="relative">
            <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#8996A9]"
            >
                $
            </span>
            <input
                id={id}
                inputMode="decimal"
                autoComplete="off"
                value={value}
                disabled={disabled}
                onChange={(event) => onChange(event.target.value.replace(/[^\d.,]/g, ''))}
                placeholder={placeholder}
                className="w-full rounded-xl border border-[#D7E1EF] py-2.5 pl-7 pr-3 text-sm tabular-nums outline-none transition placeholder:text-[#A0ACBD] focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 disabled:opacity-60"
            />
        </div>
    )
}
