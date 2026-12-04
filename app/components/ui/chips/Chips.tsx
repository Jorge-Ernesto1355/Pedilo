'use client'

import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import { mergingChips, type MergingChips, type MergingChipsOptions } from './mergingChips'
import styles from './Chips.module.css'

export type ChipOption<T extends string> = { value: T; label: ReactNode }

export type ChipsProps<T extends string> = {
    /** Lo que leen los lectores de pantalla, p. ej. "Días abiertos". */
    label: string
    options: ChipOption<T>[]
    /** Los valores elegidos. */
    value: T[]
    /** Recibe la nueva lista (en el orden de `options`) y el valor que se tocó. */
    onChange: (next: T[], toggled: T) => void
    size?: 'sm' | 'md' | 'lg'
    /** Columnas iguales en una sola fila, sin palomita (para listas cortas como los días). */
    columns?: boolean
    /** Unión líquida de los vecinos elegidos. `false` deja chips simples. */
    liquid?: boolean | MergingChipsOptions
    className?: string
}

/**
 * Chips de selección múltiple (diseño de UI Peak, "Merging Chips"). Cada chip es un `button`
 * con `role="checkbox"`; los elegidos que quedan lado a lado se unen en una sola forma.
 */
export function Chips<T extends string>({
    label,
    options,
    value,
    onChange,
    size = 'md',
    columns = false,
    liquid = true,
    className,
}: ChipsProps<T>) {
    const filterId = `chips-goo-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
    const shapeRef = useRef<SVGSVGElement>(null)
    const chipRefs = useRef<(HTMLButtonElement | null)[]>([])
    const engine = useRef<MergingChips | null>(null)

    const latest = useRef(value)
    useLayoutEffect(() => {
        latest.current = value
    })

    const count = options.length
    const liquidOptions = typeof liquid === 'object' ? liquid : undefined
    const liquidOn = liquid !== false
    // Las opciones del movimiento se leen una vez por lista de opciones.
    useEffect(() => {
        const shape = shapeRef.current
        if (!liquidOn || !shape) return
        engine.current = mergingChips(
            shape,
            [...shape.querySelectorAll('rect')],
            {
                chips: () => chipRefs.current.slice(0, count).filter((el) => el !== null),
                checked: (index) => {
                    const el = chipRefs.current[index]
                    return el?.getAttribute('aria-checked') === 'true'
                },
            },
            liquidOptions,
        )
        return () => {
            engine.current?.destroy()
            engine.current = null
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [liquidOn, count])

    // El dibujo lee la selección del DOM: se redibuja cuando cambia.
    useEffect(() => {
        engine.current?.run()
    }, [value])

    const toggle = (item: T) => {
        const chosen = new Set(latest.current)
        if (chosen.has(item)) chosen.delete(item)
        else chosen.add(item)
        onChange(
            options.map((option) => option.value).filter((option) => chosen.has(option)),
            item,
        )
    }

    return (
        <div
            role="group"
            aria-label={label}
            data-size={size}
            data-columns={columns ? '' : undefined}
            className={`${styles.chips}${className ? ` ${className}` : ''}`}
        >
            {liquidOn && (
                <svg ref={shapeRef} className={styles.shape} aria-hidden="true">
                    <defs>
                        {/* Desenfocar las formas y luego afilarlas hace que se unan al acercarse. */}
                        <filter
                            id={filterId}
                            x="-10%"
                            y="-30%"
                            width="120%"
                            height="160%"
                            colorInterpolationFilters="sRGB"
                        >
                            <feGaussianBlur in="SourceGraphic" stdDeviation="3" />
                            <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11" />
                        </filter>
                    </defs>
                    <g filter={`url(#${filterId})`} fill="currentColor">
                        {options.map((option) => (
                            <g key={option.value}>
                                <rect />
                                <rect />
                            </g>
                        ))}
                    </g>
                </svg>
            )}
            {options.map((option, i) => (
                <button
                    key={option.value}
                    ref={(element) => {
                        chipRefs.current[i] = element
                    }}
                    type="button"
                    role="checkbox"
                    data-value={option.value}
                    aria-checked={value.includes(option.value)}
                    onClick={() => toggle(option.value)}
                    className={styles.chip}
                >
                    <span className={styles.tick} aria-hidden="true">
                        <svg viewBox="0 0 14 14">
                            <path d="M2.5 7.5l3 3 6-7" />
                        </svg>
                    </span>
                    {option.label}
                </button>
            ))}
        </div>
    )
}
