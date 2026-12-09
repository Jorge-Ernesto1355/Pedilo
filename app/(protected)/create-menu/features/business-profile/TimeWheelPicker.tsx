'use client'

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'

const ITEM_HEIGHT = 44
const VISIBLE_ROWS = 5
const PADDING_ROWS = Math.floor(VISIBLE_ROWS / 2)
const SETTLE_DELAY = 120

type WheelOption = { value: string; label: string }

const HOUR_OPTIONS: WheelOption[] = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hour) => ({
    value: String(hour),
    label: String(hour),
}))
const PERIOD_OPTIONS: WheelOption[] = [
    { value: 'am', label: 'a. m.' },
    { value: 'pm', label: 'p. m.' },
]

function minuteOptions(current: number): WheelOption[] {
    const minutes = Array.from({ length: 12 }, (_, index) => index * 5)
    // Un horario guardado fuera de los 5 minutos (p. ej. 9:07) se conserva.
    if (!minutes.includes(current)) minutes.push(current)
    return minutes
        .sort((a, b) => a - b)
        .map((minute) => ({ value: String(minute), label: String(minute).padStart(2, '0') }))
}

/** "17:05" → { hour: 5, minute: 5, period: 'pm' } */
export function parseTime(value: string) {
    const [rawHour, rawMinute] = (value || '09:00').split(':').map(Number)
    const hour24 = Number.isFinite(rawHour) ? rawHour : 9
    const minute = Number.isFinite(rawMinute) ? rawMinute : 0
    return {
        hour: hour24 % 12 || 12,
        minute,
        period: hour24 < 12 ? ('am' as const) : ('pm' as const),
    }
}

/** "17:00" → "5:00 p. m." */
export function formatTime12(value: string) {
    const { hour, minute, period } = parseTime(value)
    return `${hour}:${String(minute).padStart(2, '0')} ${period === 'am' ? 'a. m.' : 'p. m.'}`
}

function composeTime(hour: number, minute: number, period: 'am' | 'pm') {
    const hour24 = (hour % 12) + (period === 'pm' ? 12 : 0)
    return `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

function WheelColumn({
    label,
    options,
    value,
    onChange,
    dataCy,
    className = '',
}: {
    label: string
    options: WheelOption[]
    value: string
    onChange: (value: string) => void
    dataCy: string
    className?: string
}) {
    const scroller = useRef<HTMLDivElement>(null)
    const settleTimer = useRef<number | undefined>(undefined)
    const mounted = useRef(false)
    // Desplazamiento hecho por el código (no por la persona): al terminar no cambia el valor.
    const programmatic = useRef(false)
    const [liveIndex, setLiveIndex] = useState<number | null>(null)
    const selectedIndex = Math.max(
        0,
        options.findIndex((option) => option.value === value),
    )
    const shownIndex = liveIndex ?? selectedIndex

    // Mantiene la rueda en la opción elegida cuando el valor cambia desde fuera (atajos, teclado).
    useEffect(() => {
        const element = scroller.current
        // Si la persona está arrastrando la rueda, su gesto manda.
        if (!element || (settleTimer.current !== undefined && !programmatic.current)) return
        const top = selectedIndex * ITEM_HEIGHT
        if (Math.abs(element.scrollTop - top) < 1) return
        programmatic.current = true
        // Navegadores sin scrollTo con opciones (y jsdom): salto directo.
        if (typeof element.scrollTo === 'function')
            element.scrollTo({ top, behavior: mounted.current ? 'smooth' : 'auto' })
        else element.scrollTop = top
        mounted.current = true
    }, [selectedIndex])

    useEffect(() => () => window.clearTimeout(settleTimer.current), [])

    function handleScroll() {
        const element = scroller.current
        if (!element) return
        const index = Math.min(
            options.length - 1,
            Math.max(0, Math.round(element.scrollTop / ITEM_HEIGHT)),
        )
        setLiveIndex(index)
        window.clearTimeout(settleTimer.current)
        settleTimer.current = window.setTimeout(() => {
            settleTimer.current = undefined
            setLiveIndex(null)
            if (programmatic.current) {
                programmatic.current = false
                return
            }
            const option = options[index]
            if (option && option.value !== value) onChange(option.value)
        }, SETTLE_DELAY)
    }

    function step(delta: number) {
        const next = options[Math.min(options.length - 1, Math.max(0, selectedIndex + delta))]
        if (next && next.value !== value) onChange(next.value)
    }

    function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
        const moves: Record<string, number> = {
            ArrowUp: -1,
            ArrowDown: 1,
            PageUp: -3,
            PageDown: 3,
            Home: -options.length,
            End: options.length,
        }
        const delta = moves[event.key]
        if (delta === undefined) return
        event.preventDefault()
        step(delta)
    }

    return (
        <div
            ref={scroller}
            role="spinbutton"
            tabIndex={0}
            aria-label={label}
            aria-valuenow={selectedIndex}
            aria-valuemin={0}
            aria-valuemax={options.length - 1}
            aria-valuetext={options[selectedIndex]?.label}
            data-cy={dataCy}
            onScroll={handleScroll}
            onKeyDown={handleKeyDown}
            style={{ height: ITEM_HEIGHT * VISIBLE_ROWS }}
            className={`relative z-10 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-xl outline-none [scrollbar-width:none] focus-visible:ring-4 focus-visible:ring-[#2451C5]/15 [&::-webkit-scrollbar]:hidden ${className}`}
        >
            <div aria-hidden="true" style={{ height: ITEM_HEIGHT * PADDING_ROWS }} />
            {options.map((option, index) => {
                const selected = index === shownIndex
                return (
                    <button
                        key={option.value}
                        type="button"
                        tabIndex={-1}
                        aria-hidden="true"
                        data-value={option.value}
                        onClick={() => {
                            if (option.value !== value) onChange(option.value)
                        }}
                        style={{ height: ITEM_HEIGHT }}
                        className={`flex w-full snap-center items-center justify-center text-xl tabular-nums transition-colors ${
                            selected
                                ? 'font-bold text-[#12234A]'
                                : 'font-medium text-[#8996A9] hover:text-[#53647D]'
                        }`}
                    >
                        {option.label}
                    </button>
                )
            })}
            <div aria-hidden="true" style={{ height: ITEM_HEIGHT * PADDING_ROWS }} />
        </div>
    )
}

/**
 * Selector de hora con ruedas (hora, minutos, a. m./p. m.), al estilo del iPhone pero plano:
 * todas las opciones tienen el mismo tamaño para que se lean sin distorsión. El valor entra y
 * sale como "HH:mm" (24 horas).
 */
export function TimeWheelPicker({
    label,
    value,
    onChange,
    dataCy,
}: {
    label: string
    value: string
    onChange: (value: string) => void
    dataCy: string
}) {
    const { hour, minute, period } = parseTime(value)

    return (
        <div
            role="group"
            aria-label={label}
            data-cy={dataCy}
            className="relative grid grid-cols-[1fr_auto_1fr_1.2fr] items-center gap-1 rounded-2xl border border-[#DCE5F3] bg-white px-2"
        >
            {/* Franja que marca la fila elegida. */}
            <div
                aria-hidden="true"
                style={{ height: ITEM_HEIGHT }}
                className="pointer-events-none absolute inset-x-2 top-1/2 -translate-y-1/2 rounded-xl bg-[#EEF3FF]"
            />
            <WheelColumn
                label={`${label}: hora`}
                dataCy={`${dataCy}-hour`}
                options={HOUR_OPTIONS}
                value={String(hour)}
                onChange={(next) => onChange(composeTime(Number(next), minute, period))}
            />
            <span aria-hidden="true" className="relative z-10 text-xl font-bold text-[#12234A]">
                :
            </span>
            <WheelColumn
                label={`${label}: minutos`}
                dataCy={`${dataCy}-minute`}
                options={minuteOptions(minute)}
                value={String(minute)}
                onChange={(next) => onChange(composeTime(hour, Number(next), period))}
            />
            <WheelColumn
                label={`${label}: a. m. o p. m.`}
                dataCy={`${dataCy}-period`}
                options={PERIOD_OPTIONS}
                value={period}
                onChange={(next) => onChange(composeTime(hour, minute, next as 'am' | 'pm'))}
            />
        </div>
    )
}
