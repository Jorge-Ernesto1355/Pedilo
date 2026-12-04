'use client'

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import type { MouseEvent, PointerEvent } from 'react'
import { Minus, Plus } from 'lucide-react'
import { cn } from '@/app/home/libs/utils'
import { QtyNumber } from './QtyNumber'

/**
 * - `grouped`: un solo bloque con borde; "−" gris y "+" azul. Es el selector del carrito y del menú.
 * - `split`: dos botones con borde propio y color neutro. Para formularios (edición, combos, personas).
 */
type Variant = 'grouped' | 'split'

/**
 * grouped · `compact`: altura fija de 32px, para listas densas (carrito del panel y barra móvil).
 * grouped · `sm`: 40px de toque en móvil y compacto desde `sm`.
 * grouped · `md`: cantidad principal de un producto.
 * split · `sm`: botones de 32px · split · `md`: botones de 40px.
 */
type Size = 'compact' | 'sm' | 'md'

const focusRing =
    'outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]/30 disabled:cursor-not-allowed'

const styles: Record<
    Variant,
    Partial<
        Record<
            Size,
            {
                root: string
                button: string
                minus: string
                plus: string
                icon: string
                value: string
            }
        >
    >
> = {
    grouped: {
        compact: {
            root: 'h-8 rounded-lg border border-[#DCE5F3] p-px',
            button: 'size-7 rounded-md',
            minus: 'text-[#65738A] hover:bg-[#F5F8FC]',
            plus: 'text-[#2451C5] hover:bg-[#EAF0FF]',
            icon: 'size-3.5',
            value: 'w-4 text-xs',
        },
        sm: {
            root: 'min-h-11 gap-1 rounded-lg border border-[#DCE5F3] px-1 sm:min-h-8 sm:gap-2',
            button: 'size-10 rounded sm:size-6',
            minus: 'text-[#65738A] hover:bg-[#F5F8FC]',
            plus: 'text-[#2451C5] hover:bg-[#EAF0FF]',
            icon: 'size-3.5',
            value: 'w-4 text-xs',
        },
        md: {
            root: 'min-h-12 gap-0.5 rounded-xl border border-[#DCE5F3] px-1',
            button: 'size-9 rounded-lg sm:size-10',
            minus: 'text-[#65738A] hover:bg-[#F5F8FC]',
            plus: 'text-[#2451C5] hover:bg-[#EAF0FF]',
            icon: 'size-4',
            value: 'w-6 text-sm',
        },
    },
    split: {
        sm: {
            root: 'gap-2',
            button: 'size-8 rounded-lg border border-[#D7E1EF] hover:bg-[#F3F6FB]',
            minus: 'text-[#53647D]',
            plus: 'text-[#243556]',
            icon: 'size-4',
            value: 'min-w-6 text-sm',
        },
        md: {
            root: 'gap-2',
            button: 'size-10 rounded-xl border border-[#D7E1EF] hover:bg-[#F3F6FB]',
            minus: 'text-[#243556]',
            plus: 'text-[#243556]',
            icon: 'size-4',
            value: 'w-8 text-lg',
        },
    },
}

const preventFocus = (event: MouseEvent) => event.preventDefault()
/** Mantener presionado en móvil abre el menú contextual; aquí significa "repetir". */
const preventHoldMenu = (event: MouseEvent) => event.preventDefault()

/** Tiempo presionado antes de empezar a repetir. */
const HOLD_DELAY_MS = 400
/** Ritmo de la primera repetición; cada una es un poco más rápida hasta el mínimo. */
const FIRST_REPEAT_MS = 180
const FASTEST_REPEAT_MS = 60
const REPEAT_ACCELERATION = 0.88

/**
 * Mantener presionado un botón repite `tick` mientras devuelva `true`: empieza a los 400ms y
 * acelera poco a poco. `tick` recibe cuántas repeticiones van, para calcular el valor sin esperar
 * a que el padre vuelva a renderizar. El click que llega al soltar se ignora si ya hubo repeticiones, para no
 * sumar uno de más.
 */
function useHoldToRepeat(enabled: boolean) {
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
    const repeated = useRef(false)

    const stop = useCallback(() => {
        clearTimeout(timer.current)
        timer.current = undefined
    }, [])
    useEffect(() => stop, [stop])
    useEffect(() => {
        if (!enabled) stop()
    }, [enabled, stop])

    const start = (tick: (done: number) => boolean) => {
        stop()
        repeated.current = false
        let interval = FIRST_REPEAT_MS
        let done = 0
        const run = () => {
            if (!tick(done)) return stop()
            done += 1
            repeated.current = true
            timer.current = setTimeout(run, interval)
            interval = Math.max(FASTEST_REPEAT_MS, interval * REPEAT_ACCELERATION)
        }
        timer.current = setTimeout(run, HOLD_DELAY_MS)
    }

    return {
        /** Empieza a contar al presionar con el botón principal (0; mouse, dedo o lápiz). */
        start: (event: PointerEvent, tick: (done: number) => boolean) => {
            if (enabled && !event.button) start(tick)
        },
        stop,
        /** `true` si este click es el de soltar tras repetir. Los de teclado (`detail === 0`) siempre cuentan. */
        consumeRepeat: (event: MouseEvent) => {
            if (event.detail === 0 || !repeated.current) return false
            repeated.current = false
            return true
        },
    }
}

export type QuantityStepperProps = {
    value: number
    onDecrement: () => void
    onIncrement: () => void
    /** Texto accesible de cada botón; las pruebas lo usan como selector. */
    decrementLabel: string
    incrementLabel: string
    /** "−" se desactiva en `value <= min` y "+" en `value >= max`. Sin límite si no se pasan. */
    min?: number
    max?: number
    /** Desactiva ambos botones (p. ej. mientras se guarda). */
    disabled?: boolean
    /** Desactiva solo "+" por una razón distinta al máximo (p. ej. opción agotada). */
    incrementDisabled?: boolean
    variant?: Variant
    size?: Size
    /** Con el mouse no se roba el foco: Enter sigue activando la acción principal del formulario. */
    preserveFocus?: boolean
    /**
     * Mantener presionado repite el cambio. Desactívalo cuando cada cambio se guarda en el
     * servidor, para no mandar una petición por repetición.
     */
    holdToRepeat?: boolean
    className?: string
    valueClassName?: string
    'data-testid'?: string
    valueTestId?: string
}

/** Selector de cantidad −/+ compartido. El número central es `QtyNumber`. */
export function QuantityStepper({
    value,
    onDecrement,
    onIncrement,
    decrementLabel,
    incrementLabel,
    min,
    max,
    disabled = false,
    incrementDisabled = false,
    variant = 'grouped',
    size = 'sm',
    preserveFocus = false,
    holdToRepeat = true,
    className,
    valueClassName,
    'data-testid': testId,
    valueTestId,
}: QuantityStepperProps) {
    const style = styles[variant][size] ?? styles[variant].sm!
    const button = cn(
        'pedilo-squish grid shrink-0 touch-manipulation select-none place-items-center transition-colors [-webkit-touch-callout:none] disabled:opacity-40',
        focusRing,
        style.button,
    )
    const onMouseDown = preserveFocus ? preventFocus : undefined
    const canDecrement = !disabled && (min === undefined || value > min)
    const canIncrement = !disabled && !incrementDisabled && (max === undefined || value < max)

    // Bloqueos y handlers del último render: pueden cambiar mientras se mantiene presionado.
    const latest = useRef({ disabled, incrementDisabled, onDecrement, onIncrement })
    useLayoutEffect(() => {
        latest.current = { disabled, incrementDisabled, onDecrement, onIncrement }
    })
    const hold = useHoldToRepeat(holdToRepeat)

    // `value` es el del render en que se presionó; `done` cuántas repeticiones ya se aplicaron.
    // Sin mínimo (carrito), llegar a 0 quita la línea: eso solo pasa con un toque, no repitiendo.
    const decrementTick = (done: number) => {
        const { disabled, onDecrement } = latest.current
        if (disabled || value - done <= (min ?? 1)) return false
        onDecrement()
        return true
    }
    const incrementTick = (done: number) => {
        const { disabled, incrementDisabled, onIncrement } = latest.current
        if (disabled || incrementDisabled || (max !== undefined && value + done >= max))
            return false
        onIncrement()
        return true
    }

    return (
        <div
            data-testid={testId}
            className={cn('flex shrink-0 items-center', style.root, className)}
        >
            <button
                type="button"
                aria-label={decrementLabel}
                data-tooltip={
                    holdToRepeat ? 'Resta uno · mantén presionado para restar varios' : 'Resta uno'
                }
                disabled={!canDecrement}
                onClick={(event) => {
                    if (!hold.consumeRepeat(event)) onDecrement()
                }}
                onMouseDown={onMouseDown}
                onPointerDown={(event) => hold.start(event, decrementTick)}
                onPointerUp={hold.stop}
                onPointerLeave={hold.stop}
                onPointerCancel={hold.stop}
                onContextMenu={preventHoldMenu}
                className={cn(button, style.minus)}
            >
                <Minus className={style.icon} aria-hidden="true" />
            </button>
            <QtyNumber
                value={value}
                data-testid={valueTestId}
                className={cn(
                    'text-center font-bold tabular-nums text-[#12234A]',
                    style.value,
                    valueClassName,
                )}
            />
            <button
                type="button"
                aria-label={incrementLabel}
                data-tooltip={
                    holdToRepeat ? 'Suma uno · mantén presionado para sumar varios' : 'Suma uno'
                }
                disabled={!canIncrement}
                onClick={(event) => {
                    if (!hold.consumeRepeat(event)) onIncrement()
                }}
                onMouseDown={onMouseDown}
                onPointerDown={(event) => hold.start(event, incrementTick)}
                onPointerUp={hold.stop}
                onPointerLeave={hold.stop}
                onPointerCancel={hold.stop}
                onContextMenu={preventHoldMenu}
                className={cn(button, style.plus)}
            >
                <Plus className={style.icon} aria-hidden="true" />
            </button>
        </div>
    )
}
