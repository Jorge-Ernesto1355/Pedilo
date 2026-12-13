'use client'

import { memo } from 'react'
import { motion } from 'motion/react'
import { Check } from 'lucide-react'
import { Checkbox } from '@/app/components/ui/Checkbox'
import {
    INGREDIENT_NAME_MAX_LENGTH,
    type DraftErrors,
    type EditableIngredient,
} from './menuImportDraft'
import type { IngredientUnit } from './menuImport.types'

const SPRING = { type: 'spring', stiffness: 420, damping: 32 } as const
const stagger = (index: number) => Math.min(index * 0.03, 0.35)

const UNITS: Array<{ value: IngredientUnit; short: string; long: string }> = [
    { value: 'G', short: 'g', long: 'gramos' },
    { value: 'ML', short: 'ml', long: 'mililitros' },
    { value: 'UNIT', short: 'pza', long: 'piezas' },
]
const MAX_NAMED_PRODUCTS = 4

export type IngredientChange = (key: string, patch: Partial<EditableIngredient>) => void

type IngredientsReviewProps = {
    ingredients: EditableIngredient[]
    /** Clave del ingrediente → productos marcados que lo usan. */
    usage: Map<string, string[]>
    errors: DraftErrors
    position: number
    reducedMotion: boolean
    onChange: IngredientChange
}

/**
 * Ingredientes que la lectura separó de las descripciones (sin "gratinado con", "envuelto en"…).
 * Cada uno dice qué productos lo usan. Los nuevos se crean en Inventario sin cantidades; los que
 * ya existen se muestran aparte y no se duplican.
 */
export function IngredientsReview({
    ingredients,
    usage,
    errors,
    position,
    reducedMotion,
    onChange,
}: IngredientsReviewProps) {
    const fresh = ingredients.filter((ingredient) => !ingredient.existingIngredientId)
    const known = ingredients.filter((ingredient) => ingredient.existingIngredientId)
    const chosen = fresh.filter((ingredient) => ingredient.included).length
    const allChosen = chosen === fresh.length

    return (
        <motion.section
            aria-label="Ingredientes detectados"
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: 0.08 + stagger(position * 2) }}
            className="rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_14px_34px_-30px_rgba(16,34,74,.6)]"
        >
            <header className="rounded-t-2xl border-b border-[#E8EEF6] bg-[#FBFCFE] px-3.5 py-3.5 sm:px-4">
                <div className="flex items-center gap-2.5">
                    <h3 className="min-w-0 flex-1 font-display text-lg tracking-[-.03em] text-[#10224A]">
                        Ingredientes
                    </h3>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-[#8996A9]">
                        {fresh.length > 0 && `${chosen} por crear`}
                        {fresh.length > 0 && known.length > 0 && ' · '}
                        {known.length > 0 && `${known.length} ya en inventario`}
                    </span>
                </div>
                <p className="mt-1.5 text-xs leading-5 text-[#62718A]">
                    Los separamos de las descripciones. Se agregan a Inventario sin stock y los que
                    ya tienes no se duplican. Se ligan a un producto cuando escribes cuánto lleva,
                    en el producto o en una receta sugerida.
                </p>
            </header>

            {fresh.length > 0 && (
                <ul>
                    {fresh.map((ingredient, index) => (
                        <NewIngredientRow
                            key={ingredient.key}
                            ingredient={ingredient}
                            usedBy={usage.get(ingredient.key) ?? []}
                            error={errors[`ingredient:${ingredient.key}`]}
                            enterDelay={0.14 + stagger(position * 2 + index)}
                            reducedMotion={reducedMotion}
                            onChange={onChange}
                        />
                    ))}
                </ul>
            )}

            {fresh.length > 1 && (
                <div className="flex justify-end border-t border-[#EEF2F8] px-2 py-1.5">
                    <button
                        type="button"
                        onClick={() =>
                            fresh.forEach((ingredient) =>
                                onChange(ingredient.key, { included: !allChosen }),
                            )
                        }
                        className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#2451C5] transition hover:bg-[#EEF3FF]"
                    >
                        {allChosen ? 'Desmarcar todos' : 'Marcar todos'}
                    </button>
                </div>
            )}

            {known.length > 0 && (
                <div className={fresh.length > 0 ? 'border-t border-[#E8EEF6]' : ''}>
                    <p className="px-3.5 pb-1 pt-3 text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9] sm:px-4">
                        Ya en tu inventario
                    </p>
                    <ul>
                        {known.map((ingredient) => (
                            <li
                                key={ingredient.key}
                                className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 border-b border-[#EEF2F8] px-3.5 py-2.5 last:border-b-0 sm:px-4"
                            >
                                <span
                                    aria-hidden="true"
                                    className="mt-0.5 grid size-5 place-items-center rounded-full bg-[#E5F4EC] text-[#23814C]"
                                >
                                    <Check className="size-3" strokeWidth={3} />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold text-[#243556]">
                                        {ingredient.name}
                                        <span className="ml-2 text-xs font-medium text-[#8996A9]">
                                            {unitLabel(ingredient.unit)}
                                        </span>
                                    </p>
                                    <UsageLine names={usage.get(ingredient.key) ?? []} />
                                </div>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </motion.section>
    )
}

const NewIngredientRow = memo(function NewIngredientRow({
    ingredient,
    usedBy,
    error,
    enterDelay,
    reducedMotion,
    onChange,
}: {
    ingredient: EditableIngredient
    usedBy: string[]
    error?: string
    enterDelay: number
    reducedMotion: boolean
    onChange: IngredientChange
}) {
    const disabled = !ingredient.included
    const label = ingredient.name.trim() || 'ingrediente sin nombre'

    return (
        <motion.li
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: enterDelay }}
            className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 border-b border-[#EEF2F8] px-3.5 py-3 transition-colors last:border-b-0 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:px-4 ${disabled ? 'bg-[#FAFBFD]' : ''}`}
        >
            <label className="flex items-start pt-2">
                <span className="sr-only">Crear {label}</span>
                <Checkbox
                    checked={ingredient.included}
                    onChange={(event) =>
                        onChange(ingredient.key, { included: event.target.checked })
                    }
                />
            </label>
            <div
                className={`min-w-0 space-y-1 transition-opacity duration-200 ${disabled ? 'opacity-50' : ''}`}
            >
                <input
                    value={ingredient.name}
                    maxLength={INGREDIENT_NAME_MAX_LENGTH}
                    disabled={disabled}
                    aria-label={`Nombre del ingrediente ${label}`}
                    aria-invalid={Boolean(error)}
                    onChange={(event) => onChange(ingredient.key, { name: event.target.value })}
                    className={`w-full rounded-lg border bg-white px-2.5 py-2 text-sm font-semibold text-[#243556] outline-none transition focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 disabled:cursor-not-allowed disabled:bg-transparent ${error ? 'border-[#E5484D] focus:border-[#B42318] focus:ring-[#B42318]/10' : 'border-[#E3EAF4] hover:border-[#C9D7EA]'} ${disabled ? 'line-through decoration-[#A0ACBD]' : ''}`}
                />
                {error && <p className="text-xs text-[#B42318]">{error}</p>}
                <UsageLine names={usedBy} />
            </div>
            <div
                role="radiogroup"
                aria-label={`Unidad de ${label}`}
                className={`col-start-2 inline-flex h-9 self-start justify-self-start rounded-lg border border-[#E3EAF4] bg-[#F6F8FC] p-0.5 transition-opacity sm:col-start-3 sm:row-start-1 ${disabled ? 'opacity-50' : ''}`}
            >
                {UNITS.map((unit) => {
                    const active = ingredient.unit === unit.value
                    return (
                        <button
                            key={unit.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={unit.long}
                            title={unit.long}
                            disabled={disabled}
                            onClick={() => onChange(ingredient.key, { unit: unit.value })}
                            className={`min-w-11 rounded-md px-2 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]/30 disabled:cursor-not-allowed ${active ? 'bg-white text-[#10224A] shadow-[0_1px_2px_rgba(16,34,74,.12)]' : 'text-[#8996A9] hover:text-[#4D5D78]'}`}
                        >
                            {unit.short}
                        </button>
                    )
                })}
            </div>
        </motion.li>
    )
})

/** "Lo usan Pastor, Gringa y Campechano" (con tope y "N más"). */
function UsageLine({ names }: { names: string[] }) {
    if (names.length === 0)
        return <p className="text-xs text-[#A0ACBD]">Ningún producto marcado lo usa</p>
    const shown = names.slice(0, MAX_NAMED_PRODUCTS)
    const rest = names.length - shown.length
    const list =
        rest > 0
            ? `${shown.join(', ')} y ${rest} más`
            : shown.length > 1
              ? `${shown.slice(0, -1).join(', ')} y ${shown.at(-1)}`
              : shown[0]
    return (
        <p className="text-xs leading-5 text-[#62718A]" title={names.join(', ')}>
            {names.length === 1 ? 'Lo usa ' : 'Lo usan '}
            <span className="font-semibold text-[#4D5D78]">{list}</span>
        </p>
    )
}

function unitLabel(unit: IngredientUnit) {
    return UNITS.find((item) => item.value === unit)?.long ?? ''
}
