'use client'

import {
    useEffect,
    useLayoutEffect,
    useRef,
    type CSSProperties,
    type KeyboardEvent,
    type ReactNode,
} from 'react'
import { liquidMarker, type LiquidMarker, type LiquidMarkerOptions } from './liquidMarker'
import styles from './Segmented.module.css'

export type SegmentedOption<T extends string> = { value: T; label: ReactNode }

export type SegmentedProps<T extends string> = {
    /** Lo que leen los lectores de pantalla, p. ej. "Periodo de ventas". */
    label: string
    /** De dos a cinco opciones; todas miden lo mismo. */
    options: SegmentedOption<T>[]
    value: T
    onChange: (value: T) => void
    size?: 'sm' | 'md' | 'lg'
    /** Ocupa todo el ancho: `always`, o `mobile` solo debajo de `sm`. */
    block?: 'always' | 'mobile'
    /** Marcador líquido y arrastrar para elegir. `false` deja el marcador de CSS. */
    fluid?: boolean | LiquidMarkerOptions
    className?: string
}

/**
 * Control segmentado (diseño de UI Peak). Cada opción es un `button` con `role="radio"`:
 * flechas, Inicio y Fin cambian la opción, y solo la elegida entra en el orden de tabulación.
 */
export function Segmented<T extends string>({
    label,
    options,
    value,
    onChange,
    size = 'md',
    block,
    fluid = true,
    className,
}: SegmentedProps<T>) {
    const index = Math.max(
        0,
        options.findIndex((option) => option.value === value),
    )
    const controlRef = useRef<HTMLDivElement>(null)
    const pathRef = useRef<SVGPathElement>(null)
    const inkRef = useRef<HTMLDivElement>(null)
    const buttonRefs = useRef<(HTMLButtonElement | null)[]>([])
    const marker = useRef<LiquidMarker | null>(null)

    // El marcador lee estos valores en sus eventos, siempre los del último render.
    const latest = useRef({ index, options, onChange })
    useLayoutEffect(() => {
        latest.current = { index, options, onChange }
    })

    const count = options.length
    const fluidOptions = typeof fluid === 'object' ? fluid : undefined
    const fluidOn = fluid !== false
    // Las opciones del movimiento se leen una vez, al montar.
    useEffect(() => {
        const control = controlRef.current
        const path = pathRef.current
        const ink = inkRef.current
        if (!fluidOn || !control || !path || !ink) return
        marker.current = liquidMarker(
            control,
            { path, ink },
            {
                count: () => latest.current.options.length,
                picked: () => latest.current.index,
                pick: (next) => {
                    const option = latest.current.options[next]
                    if (!option) return
                    latest.current.onChange(option.value)
                    buttonRefs.current[next]?.focus({ preventScroll: true })
                },
            },
            fluidOptions,
        )
        return () => {
            marker.current?.destroy()
            marker.current = null
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [fluidOn, count])

    useEffect(() => {
        marker.current?.settle(index)
    }, [index])

    const select = (next: number) => {
        const option = options[next]
        if (option && next !== index) onChange(option.value)
    }

    const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
        const lastIndex = count - 1
        const next =
            event.key === 'ArrowRight' || event.key === 'ArrowDown'
                ? Math.min(lastIndex, index + 1)
                : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                  ? Math.max(0, index - 1)
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? lastIndex
                      : null
        if (next === null) return
        event.preventDefault()
        select(next)
        buttonRefs.current[next]?.focus()
    }

    return (
        <div
            ref={controlRef}
            role="radiogroup"
            aria-label={label}
            data-size={size}
            data-block={block}
            className={`${styles.seg}${className ? ` ${className}` : ''}`}
            style={{ '--seg-n': count, '--seg-i': index } as CSSProperties}
        >
            {options.map((option, i) => (
                <button
                    key={option.value}
                    ref={(element) => {
                        buttonRefs.current[i] = element
                    }}
                    type="button"
                    role="radio"
                    data-value={option.value}
                    aria-checked={i === index}
                    tabIndex={i === index ? 0 : -1}
                    onClick={() => select(i)}
                    onKeyDown={onKeyDown}
                    className={styles.option}
                >
                    <span className={styles.text}>{option.label}</span>
                </button>
            ))}
            <svg className={styles.liquid} aria-hidden="true">
                <path ref={pathRef} />
            </svg>
            <div ref={inkRef} className={styles.ink} aria-hidden="true">
                {options.map((option) => (
                    <span key={option.value} className={styles.inkOption}>
                        <span className={styles.text}>{option.label}</span>
                    </span>
                ))}
            </div>
        </div>
    )
}
