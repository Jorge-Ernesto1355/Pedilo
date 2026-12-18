'use client'

import { useEffect, useState } from 'react'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { AlertTriangle } from 'lucide-react'

type MenuScanSuccessProps = {
    products: number
    missingPrices: number
    /** Categorías leídas, en el orden del menú, con cuántos productos trae cada una. */
    categories: Array<{ name: string; products: number }>
    /** Pasa solo a la revisión después de este tiempo; `null` para esperar al botón. */
    autoContinueMs: number | null
    onContinue: () => void
    /** Acelera toda la animación (la demostración del home usa más de 1). */
    speed?: number
    /** Ingredientes detectados, en orden; `existing` = cuántos ya están en el inventario. */
    ingredients?: { names: string[]; existing: number }
    /** Nombres de las recetas base sugeridas. */
    recipes?: string[]
    /** Extras detectados ("Queso", "Tocino"): van a las opciones globales. */
    extras?: string[]
    /** Productos que parecen combos: el dueño los confirma en la revisión. */
    combos?: string[]
}

const SPRING = { type: 'spring', stiffness: 380, damping: 26 } as const
const MAX_CHIPS = 5
const MAX_INGREDIENT_NAMES = 4

/**
 * Cierre de la lectura: una palomita que se dibuja, los totales reales contando hacia arriba y
 * las categorías encontradas entrando una por una. Después lleva sola a la revisión, con una barra
 * que muestra cuánto falta (o antes, con el botón).
 */
export function MenuScanSuccess({
    products,
    missingPrices,
    categories,
    autoContinueMs,
    onContinue,
    speed = 1,
    ingredients,
    recipes = [],
    extras = [],
    combos = [],
}: MenuScanSuccessProps) {
    const reducedMotion = Boolean(useReducedMotion())
    // Retrasos de entrada en segundos, escalados por la velocidad.
    const at = (seconds: number) => seconds / speed
    const pricesRead = products - missingPrices
    const visibleChips = categories.slice(0, MAX_CHIPS)
    const hiddenChips = categories.length - visibleChips.length
    const ingredientNames = ingredients?.names ?? []
    const hasIngredients = ingredientNames.length > 0

    useEffect(() => {
        if (autoContinueMs === null) return
        const timer = window.setTimeout(onContinue, autoContinueMs)
        return () => window.clearTimeout(timer)
    }, [autoContinueMs, onContinue])

    return (
        <div className="mx-auto flex max-w-[460px] flex-col items-center py-2 text-center">
            <CheckBurst reducedMotion={reducedMotion} speed={speed} />

            <motion.h3
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING, delay: at(0.35) }}
                className="mt-5 font-display text-2xl tracking-[-.04em] text-[#10224A]"
            >
                ¡Listo! Leímos tu menú
            </motion.h3>
            <motion.p
                initial={reducedMotion ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING, delay: at(0.45) }}
                className="mt-1 text-sm leading-6 text-[#65738A]"
            >
                Todavía no guardamos nada: revisa y corrige antes de agregarlos.
            </motion.p>

            <div
                className={`mt-6 grid w-full gap-2 ${hasIngredients ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}
            >
                <Stat
                    label="Productos"
                    value={products}
                    delay={at(0.55)}
                    speed={speed}
                    reducedMotion={reducedMotion}
                />
                <Stat
                    label="Categorías"
                    value={categories.length}
                    delay={at(0.65)}
                    speed={speed}
                    reducedMotion={reducedMotion}
                />
                <Stat
                    label="Precios leídos"
                    value={pricesRead}
                    delay={at(0.75)}
                    speed={speed}
                    reducedMotion={reducedMotion}
                    tone="green"
                />
                {hasIngredients && (
                    <Stat
                        label="Ingredientes"
                        value={ingredientNames.length}
                        delay={at(0.85)}
                        speed={speed}
                        reducedMotion={reducedMotion}
                    />
                )}
            </div>

            <ul
                className="mt-5 flex flex-wrap justify-center gap-1.5"
                aria-label="Categorías leídas"
            >
                {visibleChips.map((category, index) => (
                    <motion.li
                        key={`${category.name}-${index}`}
                        initial={reducedMotion ? false : { opacity: 0, scale: 0.7, y: 6 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        transition={{ ...SPRING, delay: at(0.95 + index * 0.08) }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5F3] bg-white px-2.5 py-1 text-xs font-semibold text-[#243556]"
                    >
                        <span className="max-w-[140px] truncate">{category.name}</span>
                        <span className="rounded bg-[#EEF3FF] px-1 text-[11px] font-bold tabular-nums text-[#2451C5]">
                            {category.products}
                        </span>
                    </motion.li>
                ))}
                {hiddenChips > 0 && (
                    <motion.li
                        initial={reducedMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ delay: at(0.95 + visibleChips.length * 0.08) }}
                        className="px-1.5 py-1 text-xs font-semibold text-[#8996A9]"
                    >
                        +{hiddenChips} más
                    </motion.li>
                )}
            </ul>

            {hasIngredients && (
                <motion.p
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SPRING, delay: at(1.15) }}
                    className="mt-3 text-xs leading-5 text-[#62718A]"
                >
                    <span className="font-semibold text-[#243556]">Ingredientes: </span>
                    {ingredientList(ingredientNames)}
                    {(ingredients?.existing ?? 0) > 0 &&
                        ` · ${ingredients!.existing} ya ${ingredients!.existing === 1 ? 'está' : 'están'} en tu inventario`}
                </motion.p>
            )}

            {recipes.length > 0 && (
                <motion.p
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SPRING, delay: at(1.22) }}
                    className="mt-1 text-xs leading-5 text-[#62718A]"
                >
                    <span className="font-semibold text-[#243556]">
                        {recipes.length === 1 ? 'Receta sugerida: ' : 'Recetas sugeridas: '}
                    </span>
                    {ingredientList(recipes)}
                </motion.p>
            )}

            {extras.length > 0 && (
                <motion.p
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SPRING, delay: at(1.26) }}
                    className="mt-1 text-xs leading-5 text-[#62718A]"
                >
                    <span className="font-semibold text-[#243556]">Extras: </span>
                    {ingredientList(extras)}
                </motion.p>
            )}

            {combos.length > 0 && (
                <motion.p
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ ...SPRING, delay: at(1.28) }}
                    className="mt-1 text-xs leading-5 text-[#62718A]"
                >
                    <span className="font-semibold text-[#243556]">
                        {combos.length === 1 ? 'Combo por confirmar: ' : 'Combos por confirmar: '}
                    </span>
                    {ingredientList(combos)}
                </motion.p>
            )}

            {missingPrices > 0 && (
                <motion.p
                    initial={reducedMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: at(1.3) }}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-[#FFF6E5] px-2.5 py-1.5 text-xs font-semibold text-[#8A5A00]"
                >
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                    {missingPrices === 1
                        ? '1 producto sin precio: lo marcamos para que lo completes.'
                        : `${missingPrices} productos sin precio: los marcamos para que los completes.`}
                </motion.p>
            )}

            {autoContinueMs !== null && (
                <AutoContinueBar durationMs={autoContinueMs} reducedMotion={reducedMotion} />
            )}
        </div>
    )
}

/** "Piña, Cebolla, Cilantro, Queso y 4 más". */
function ingredientList(names: string[]) {
    const shown = names.slice(0, MAX_INGREDIENT_NAMES)
    const rest = names.length - shown.length
    if (rest > 0) return `${shown.join(', ')} y ${rest} más`
    if (shown.length === 1) return shown[0]
    return `${shown.slice(0, -1).join(', ')} y ${shown.at(-1)}`
}

function CheckBurst({ reducedMotion, speed }: { reducedMotion: boolean; speed: number }) {
    return (
        <div className="relative grid size-20 place-items-center" aria-hidden="true">
            {!reducedMotion &&
                [0, 0.18].map((delay) => (
                    <motion.span
                        key={delay}
                        className="absolute inset-0 rounded-full border-2 border-[#23814C]"
                        initial={{ scale: 0.6, opacity: 0.55 }}
                        animate={{ scale: 1.65, opacity: 0 }}
                        transition={{
                            duration: 0.9 / speed,
                            delay: (0.15 + delay) / speed,
                            ease: 'easeOut',
                        }}
                    />
                ))}
            <motion.span
                className="absolute inset-0 rounded-full bg-[#E5F4EC]"
                initial={reducedMotion ? false : { scale: 0 }}
                animate={{ scale: 1 }}
                transition={SPRING}
            />
            <motion.span
                className="relative grid size-14 place-items-center rounded-full bg-[#23814C] shadow-[0_10px_24px_-10px_rgba(35,129,76,.8)]"
                initial={reducedMotion ? false : { scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ ...SPRING, delay: 0.08 / speed }}
            >
                <svg viewBox="0 0 24 24" className="size-7" fill="none">
                    <motion.path
                        d="M5 12.5l4.5 4.5L19 7.5"
                        stroke="white"
                        strokeWidth={2.75}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        initial={reducedMotion ? false : { pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{
                            duration: 0.4 / speed,
                            delay: 0.25 / speed,
                            ease: [0.65, 0, 0.35, 1],
                        }}
                    />
                </svg>
            </motion.span>
        </div>
    )
}

function Stat({
    label,
    value,
    delay,
    speed,
    reducedMotion,
    tone = 'blue',
}: {
    label: string
    value: number
    delay: number
    speed: number
    reducedMotion: boolean
    tone?: 'blue' | 'green'
}) {
    const count = useMotionValue(reducedMotion ? value : 0)
    const rounded = useTransform(count, (latest) => Math.round(latest))
    const [shown, setShown] = useState(reducedMotion ? value : 0)

    useEffect(() => rounded.on('change', setShown), [rounded])
    useEffect(() => {
        if (reducedMotion) {
            count.set(value)
            return
        }
        const controls = animate(count, value, {
            duration: 0.9 / speed,
            delay,
            ease: [0.16, 1, 0.3, 1],
        })
        return () => controls.stop()
    }, [count, value, delay, speed, reducedMotion])

    return (
        <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: Math.max(0, delay - 0.1 / speed) }}
            className="rounded-xl border border-[#DCE5F3] bg-[#FBFCFE] px-2 py-3"
        >
            <p
                className={`font-display text-2xl tabular-nums tracking-[-.04em] ${tone === 'green' ? 'text-[#23814C]' : 'text-[#10224A]'}`}
            >
                {shown}
            </p>
            <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-[.08em] text-[#8996A9]">
                {label}
            </p>
        </motion.div>
    )
}

function AutoContinueBar({
    durationMs,
    reducedMotion,
}: {
    durationMs: number
    reducedMotion: boolean
}) {
    return (
        <div className="mt-6 w-full max-w-[220px]">
            <div className="h-1 overflow-hidden rounded-full bg-[#E8EEF6]">
                <motion.div
                    className="h-full origin-left rounded-full bg-[#2451C5]"
                    initial={{ scaleX: reducedMotion ? 1 : 0 }}
                    animate={{ scaleX: 1 }}
                    transition={{ duration: durationMs / 1000, ease: 'linear' }}
                />
            </div>
            <p className="mt-2 text-xs text-[#8996A9]">Te llevamos a revisarlos…</p>
        </div>
    )
}
