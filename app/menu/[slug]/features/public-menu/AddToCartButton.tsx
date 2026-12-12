'use client'

import { ShoppingCart, SlidersHorizontal } from 'lucide-react'
import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import { QUICK_ADD_MERGE_MS } from './useOrderCart'

/** Cuánto se queda el botón en «Agregado» después del último toque. */
const ADDED_FEEDBACK_MS = 1_400

export type AddedBurst = {
    /** Cambia en cada toque: vuelve a montar las piezas animadas para repetir la animación. */
    id: number
    /** Toques seguidos (menos de `QUICK_ADD_MERGE_MS` entre uno y otro): los mismos que suma el carrito. */
    count: number
    at: number
}

/**
 * Estado «recién agregado» de un botón: cuenta los toques seguidos igual que la línea del
 * carrito y vuelve a reposo `ADDED_FEEDBACK_MS` después del último.
 */
export function useAddedBurst() {
    const [burst, setBurst] = useState<AddedBurst | null>(null)

    useEffect(() => {
        if (!burst) return
        const timer = window.setTimeout(() => setBurst(null), ADDED_FEEDBACK_MS)
        return () => window.clearTimeout(timer)
    }, [burst])

    const trigger = useCallback(() => {
        const now = Date.now()
        setBurst((current) => ({
            id: (current?.id ?? 0) + 1,
            count: current && now - current.at <= QUICK_ADD_MERGE_MS ? current.count + 1 : 1,
            at: now,
        }))
    }, [])

    return [burst, trigger] as const
}

/**
 * Rodillo de «agregado» (este botón, el «+» de la captura y «Agregar al pedido»): el contenido
 * en reposo sale hacia arriba y el nuevo entra desde abajo.
 */
export const ROLL_TRANSITION =
    'transition-[transform,opacity,filter] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none'
export const ROLL_OUT_UP = '-translate-y-full opacity-0 blur-[2px]'
export const ROLL_OUT_DOWN = 'translate-y-full opacity-0 blur-[2px]'
const ROLL = `absolute inset-0 flex items-center justify-center gap-1.5 ${ROLL_TRANSITION}`

type AddToCartButtonProps = {
    productName: string
    /** Texto en reposo: «Agregar al carrito» o «Seleccionar opciones». */
    label: string
    /** Si antes hay que elegir: el botón abre las opciones y no anima el agregado. */
    opensOptions?: boolean
    onPress: () => void
}

/**
 * Botón azul de «Agregar al carrito». Al agregar no cambia de color: el texto rueda hacia arriba
 * y entra «Agregado»; cada toque rápido extra rueda el contador (×2, ×3…) igual que la línea del
 * carrito. Una línea fina en la base se consume mientras otro toque todavía suma a esa línea.
 * Con «reducir movimiento» solo cambia el texto.
 */
export function AddToCartButton({
    productName,
    label,
    opensOptions = false,
    onPress,
}: AddToCartButtonProps) {
    const [burst, trigger] = useAddedBurst()

    function press(event: MouseEvent<HTMLButtonElement>) {
        // Sin esto el clic también llegaría a la tarjeta y abriría el detalle.
        event.stopPropagation()
        onPress()
        if (!opensOptions) trigger()
    }

    const added = burst !== null
    const count = burst?.count ?? 0

    return (
        <>
            <button
                type="button"
                onClick={press}
                aria-label={`${opensOptions ? 'Seleccionar opciones para' : 'Agregar al carrito:'} ${productName}`}
                data-added={added || undefined}
                className="relative isolate flex min-h-11 w-full items-center justify-center overflow-hidden rounded-xl bg-[#1E40AF] px-3 text-sm font-bold text-white transition-[background-color,transform] duration-200 hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/25 active:scale-[.97]"
            >
                <span className="relative block h-5 w-full overflow-hidden" aria-hidden="true">
                    <span className={`${ROLL} ${added ? ROLL_OUT_UP : ''}`}>
                        {opensOptions ? (
                            <SlidersHorizontal className="size-4 shrink-0" />
                        ) : (
                            <ShoppingCart className="size-4 shrink-0" />
                        )}
                        <span className="whitespace-nowrap">{label}</span>
                    </span>
                    <span className={`${ROLL} ${added ? '' : ROLL_OUT_DOWN}`}>
                        {/* Se vuelve a montar en cada toque: el carrito «recibe» el producto. */}
                        <ShoppingCart
                            key={burst?.id ?? 0}
                            className={`size-4 shrink-0 ${added ? 'pedilo-add-nudge' : ''}`}
                        />
                        <span className="whitespace-nowrap">Agregado</span>
                        {count > 1 && (
                            <span className="relative inline-flex h-5 items-center overflow-hidden tabular-nums">
                                <span key={count} className="pedilo-add-count">
                                    ×{count}
                                </span>
                            </span>
                        )}
                    </span>
                </span>
                {burst && (
                    // Ventana en la que otro toque suma a la misma línea del carrito.
                    <span
                        key={burst.id}
                        aria-hidden="true"
                        className="pedilo-add-window pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left bg-white/50 motion-reduce:hidden"
                    />
                )}
            </button>
            <span className="sr-only" aria-live="polite">
                {burst
                    ? `${productName} agregado al carrito${count > 1 ? `, ${count} seguidos` : ''}`
                    : ''}
            </span>
        </>
    )
}
