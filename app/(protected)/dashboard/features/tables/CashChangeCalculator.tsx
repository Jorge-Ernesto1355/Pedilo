'use client'

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Calculator, Wallet } from 'lucide-react'
import { formatMoney } from '../dashboard-data/formatters'

/** Pausa al escribir tras la que se calcula solo el cambio. */
export const CASH_CHANGE_DEBOUNCE_MS = 1_000

/** Solo dígitos y un punto con hasta 2 decimales ("150", "150.5", "150.50"). */
export function sanitizeCashInput(value: string) {
    const cleaned = value.replace(/,/g, '.').replace(/[^\d.]/g, '')
    const [whole = '', ...rest] = cleaned.split('.')
    if (rest.length === 0) return whole.slice(0, 7)
    return `${whole.slice(0, 7)}.${rest.join('').slice(0, 2)}`
}

/** Centavos para no arrastrar errores de punto flotante (0.1 + 0.2). */
function toCents(value: number) {
    return Math.round(value * 100)
}

/**
 * "Dinero recibido" al cerrar la cuenta: calcula el cambio (o lo que falta) solo, al dejar de
 * escribir, o al momento con "Calcular". Cuando se calcula solo, el botón hace una animación
 * corta para que se note que el resultado salió de ahí. No se guarda: es una ayuda para cobrar.
 */
export function CashChangeCalculator({ total }: { total: number }) {
    const inputId = useId()
    const [received, setReceived] = useState('')
    // Lo recibido con lo que se calculó; null mientras se escribe.
    const [calculated, setCalculated] = useState<number | null>(null)
    const [pulse, setPulse] = useState(0)
    const timer = useRef<number | undefined>(undefined)

    useEffect(() => () => window.clearTimeout(timer.current), [])

    const amount = received === '' || received === '.' ? null : Number(received)

    function calculate(value: number | null, auto: boolean) {
        window.clearTimeout(timer.current)
        timer.current = undefined
        if (value === null || !Number.isFinite(value)) return
        setCalculated(value)
        if (auto) setPulse((current) => current + 1)
    }

    function change(next: string) {
        const clean = sanitizeCashInput(next)
        setReceived(clean)
        setCalculated(null)
        window.clearTimeout(timer.current)
        const value = clean === '' || clean === '.' ? null : Number(clean)
        if (value === null) return
        timer.current = window.setTimeout(() => calculate(value, true), CASH_CHANGE_DEBOUNCE_MS)
    }

    function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key !== 'Enter') return
        event.preventDefault()
        calculate(amount, false)
    }

    const difference = calculated === null ? null : toCents(calculated) - toCents(total)

    return (
        <div data-testid="cash-change" className="mt-4 space-y-3">
            <label htmlFor={inputId} className="block text-sm font-bold text-[#243556]">
                Dinero recibido
            </label>
            <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                    <Wallet
                        className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-[#8996A9]"
                        aria-hidden="true"
                    />
                    <span
                        aria-hidden="true"
                        className="pointer-events-none absolute left-10 top-1/2 -translate-y-1/2 text-lg font-bold text-[#53647D]"
                    >
                        $
                    </span>
                    <input
                        id={inputId}
                        data-testid="cash-received"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="0.00"
                        value={received}
                        onChange={(event) => change(event.target.value)}
                        onKeyDown={handleKeyDown}
                        aria-describedby={`${inputId}-result`}
                        className="h-14 w-full rounded-xl border border-[#C9D7EA] bg-white pl-14 pr-3 text-xl font-bold tabular-nums text-[#10224A] outline-none transition placeholder:font-semibold placeholder:text-[#B5C0CF] focus:border-[#2451C5] focus:ring-2 focus:ring-[#2451C5]/15"
                    />
                </div>
                <button
                    key={pulse}
                    type="button"
                    data-testid="cash-calculate"
                    data-pulse={pulse}
                    disabled={amount === null}
                    onClick={() => calculate(amount, false)}
                    className={`inline-flex h-14 shrink-0 items-center justify-center gap-2 rounded-xl border-2 border-[#1E40AF] bg-white px-4 text-base font-bold text-[#1E40AF] transition hover:bg-[#EEF3FF] disabled:border-[#C9D7EA] disabled:text-[#8996A9] ${pulse > 0 ? 'pedilo-calc-pulse' : ''}`}
                >
                    <Calculator className="size-5" aria-hidden="true" />
                    Calcular
                </button>
            </div>

            <div id={`${inputId}-result`} aria-live="polite">
                {difference !== null &&
                    (difference >= 0 ? (
                        <p
                            data-testid="cash-change-result"
                            data-kind="change"
                            className="pedilo-reveal flex items-baseline justify-between gap-3 rounded-xl bg-[#EAF8EF] px-4 py-3"
                        >
                            <span className="text-sm font-bold text-[#14532D]">
                                {difference === 0 ? 'Pago exacto, sin cambio' : 'Cambio a entregar'}
                            </span>
                            <strong className="font-display text-2xl tabular-nums text-[#16803D]">
                                {formatMoney(difference / 100, 'MXN')}
                            </strong>
                        </p>
                    ) : (
                        <p
                            data-testid="cash-change-result"
                            data-kind="missing"
                            className="pedilo-reveal flex items-baseline justify-between gap-3 rounded-xl bg-[#FFF4F2] px-4 py-3"
                        >
                            <span className="text-sm font-bold text-[#9A2A1F]">Faltan</span>
                            <strong className="font-display text-2xl tabular-nums text-[#B42318]">
                                {formatMoney(-difference / 100, 'MXN')}
                            </strong>
                        </p>
                    ))}
            </div>
        </div>
    )
}
