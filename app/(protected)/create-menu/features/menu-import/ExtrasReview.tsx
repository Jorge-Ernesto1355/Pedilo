'use client'

import { motion } from 'motion/react'
import { Checkbox } from '@/app/components/ui/Checkbox'
import type { DraftErrors, EditableCategory } from './menuImportDraft'
import {
    EXTRA_GROUP_NAME_MAX_LENGTH,
    EXTRA_OPTION_NAME_MAX_LENGTH,
    EXTRA_SELECTIONS_MAX,
    extraGroupProducts,
    newExtraOptions,
    type EditableExtraGroup,
    type EditableExtraOption,
} from './extraGroupsDraft'

const SPRING = { type: 'spring', stiffness: 420, damping: 32 } as const

const fieldBase =
    'w-full rounded-lg border bg-white text-[#243556] outline-none transition placeholder:text-[#A0ACBD] focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 disabled:cursor-not-allowed disabled:bg-transparent'
const fieldIdle = 'border-[#E3EAF4] hover:border-[#C9D7EA]'
const fieldError = 'border-[#E5484D] focus:border-[#B42318] focus:ring-[#B42318]/10'
const smallLabel = 'text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9]'

export type ExtraGroupChange = (key: string, patch: Partial<EditableExtraGroup>) => void

type ExtrasReviewProps = {
    groups: EditableExtraGroup[]
    categories: EditableCategory[]
    errors: DraftErrors
    position: number
    reducedMotion: boolean
    onChange: ExtraGroupChange
}

/**
 * Extras que el menú ofrece para agregar a otros productos ("Extra queso $15"). Se guardan como
 * opciones globales: el dueño revisa precio y cuántas veces puede pedir el cliente cada uno, y
 * elige a qué categorías se agregan.
 */
export function ExtrasReview({
    groups,
    categories,
    errors,
    position,
    reducedMotion,
    onChange,
}: ExtrasReviewProps) {
    return (
        <motion.section
            aria-label="Extras"
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: 0.08 + Math.min(position * 0.07, 0.45) }}
            className="rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_14px_34px_-30px_rgba(16,34,74,.6)]"
        >
            <header className="rounded-t-2xl border-b border-[#E8EEF6] bg-[#FBFCFE] px-3.5 py-3.5 sm:px-4">
                <h3 className="font-display text-lg tracking-[-.03em] text-[#10224A]">Extras</h3>
                <p className="mt-1.5 text-xs leading-5 text-[#62718A]">
                    Encontramos cosas que se agregan a otros productos. Se guardan en tus opciones
                    globales y tus clientes las eligen al pedir. Mínimo y máximo son cuántas veces
                    puede pedir cada extra: deja el mínimo en 0 para que sea opcional.
                </p>
            </header>

            <ul>
                {groups.map((group) => (
                    <ExtraGroupItem
                        key={group.key}
                        group={group}
                        categories={categories}
                        errors={errors}
                        onChange={onChange}
                    />
                ))}
            </ul>
        </motion.section>
    )
}

function ExtraGroupItem({
    group,
    categories,
    errors,
    onChange,
}: {
    group: EditableExtraGroup
    categories: EditableCategory[]
    errors: DraftErrors
    onChange: ExtraGroupChange
}) {
    const prefix = `extra:${group.key}`
    const existing = group.existingGroupId !== null
    const label = group.name.trim() || 'grupo sin nombre'
    const nameError = errors[`${prefix}:name`]
    const optionsError = errors[`${prefix}:options`]
    const created = newExtraOptions(group).length
    const assigned = extraGroupProducts(group, categories).length
    const choosable = categories.filter((category) =>
        category.products.some((product) => product.included),
    )

    const setOption = (optionKey: string, patch: Partial<EditableExtraOption>) =>
        onChange(group.key, {
            options: group.options.map((option) =>
                option.key === optionKey ? { ...option, ...patch } : option,
            ),
        })

    const toggleCategory = (categoryKey: string) =>
        onChange(group.key, {
            categoryKeys: group.categoryKeys.includes(categoryKey)
                ? group.categoryKeys.filter((key) => key !== categoryKey)
                : [...group.categoryKeys, categoryKey],
        })

    return (
        <li
            className={`border-b border-[#EEF2F8] px-3.5 py-3.5 last:border-b-0 sm:px-4 ${group.included ? '' : 'bg-[#FAFBFD]'}`}
        >
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                <label className="flex items-start pt-2">
                    <span className="sr-only">Guardar {label}</span>
                    <Checkbox
                        checked={group.included}
                        onChange={(event) =>
                            onChange(group.key, { included: event.target.checked })
                        }
                    />
                </label>
                <div
                    className={`min-w-0 space-y-3 transition-opacity duration-200 ${group.included ? '' : 'opacity-50'}`}
                >
                    {existing ? (
                        <div className="pt-1.5">
                            <p className="text-sm font-bold text-[#10224A]">
                                {group.name}
                                <span className="ml-2 rounded-md bg-[#EEF2F8] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[.08em] text-[#65738A]">
                                    Ya lo tienes
                                </span>
                            </p>
                            <p className="mt-1 text-xs leading-5 text-[#62718A]">
                                {group.existingOptions.length > 0
                                    ? `Ya tiene ${group.existingOptions.join(', ')}. Solo se suman los extras nuevos; los que ya tiene no cambian.`
                                    : 'Los extras nuevos se suman a este grupo.'}
                            </p>
                        </div>
                    ) : (
                        <label className="block">
                            <span className={`mb-1 block ${smallLabel}`}>Nombre del grupo</span>
                            <input
                                value={group.name}
                                maxLength={EXTRA_GROUP_NAME_MAX_LENGTH}
                                disabled={!group.included}
                                aria-invalid={Boolean(nameError)}
                                onChange={(event) =>
                                    onChange(group.key, { name: event.target.value })
                                }
                                className={`${fieldBase} px-2.5 py-2 text-sm font-bold text-[#10224A] ${nameError ? fieldError : fieldIdle}`}
                            />
                            {nameError && (
                                <span className="mt-1 block text-xs text-[#B42318]">
                                    {nameError}
                                </span>
                            )}
                        </label>
                    )}

                    {group.options.length > 0 && (
                        <div>
                            {/* Encabezados de columna solo en pantallas anchas; en celular cada campo tiene su etiqueta. */}
                            <div className="mb-1.5 hidden grid-cols-[minmax(0,1fr)_6.5rem_4.5rem_4.5rem] gap-2 pl-7 sm:grid">
                                <span className={smallLabel}>Extra</span>
                                <span className={`${smallLabel} text-right`}>Precio</span>
                                <span className={`${smallLabel} text-center`}>Mín.</span>
                                <span className={`${smallLabel} text-center`}>Máx.</span>
                            </div>
                            <ul className="space-y-2.5 sm:space-y-1.5">
                                {group.options.map((option) => (
                                    <ExtraOptionRow
                                        key={option.key}
                                        option={option}
                                        groupIncluded={group.included}
                                        errorPrefix={`${prefix}:${option.key}`}
                                        errors={errors}
                                        onChange={(patch) => setOption(option.key, patch)}
                                    />
                                ))}
                            </ul>
                        </div>
                    )}
                    {optionsError && <p className="text-xs text-[#B42318]">{optionsError}</p>}

                    <div>
                        <p className={`mb-1.5 ${smallLabel}`}>Se agregan a</p>
                        {choosable.length === 0 ? (
                            <p className="text-xs text-[#8996A9]">
                                Marca productos arriba para poder asignarlos.
                            </p>
                        ) : (
                            <div className="flex flex-wrap gap-1.5">
                                {choosable.map((category) => {
                                    const on = group.categoryKeys.includes(category.key)
                                    const count = category.products.filter(
                                        (product) => product.included,
                                    ).length
                                    return (
                                        <button
                                            key={category.key}
                                            type="button"
                                            aria-pressed={on}
                                            disabled={!group.included}
                                            onClick={() => toggleCategory(category.key)}
                                            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:cursor-not-allowed ${on ? 'border-[#C9D7EA] bg-[#EEF3FF] text-[#2451C5]' : 'border-[#E3EAF4] bg-white text-[#65738A] hover:border-[#C9D7EA]'}`}
                                        >
                                            {category.name.trim() || 'Categoría sin nombre'}
                                            <span className="ml-1.5 tabular-nums opacity-70">
                                                {count}
                                            </span>
                                        </button>
                                    )
                                })}
                            </div>
                        )}
                    </div>

                    {group.included && (
                        <p
                            className={`text-xs font-semibold ${assigned > 0 ? 'text-[#23814C]' : 'text-[#8996A9]'}`}
                        >
                            {groupOutcome(existing, created, assigned)}
                        </p>
                    )}
                </div>
            </div>
        </li>
    )
}

function groupOutcome(existing: boolean, created: number, assigned: number): string {
    const products = `${assigned} ${assigned === 1 ? 'producto' : 'productos'}`
    const extras = `${created} ${created === 1 ? 'extra' : 'extras'}`
    if (existing && created === 0)
        return assigned > 0
            ? `Se asigna a ${products}.`
            : 'Elige categorías para asignarlo; si no, no cambia nada.'
    const what = existing ? `Se suman ${extras}` : `Se crea con ${extras}`
    return assigned > 0
        ? `${what} y se asigna a ${products}.`
        : `${what}. Sin categorías: lo asignas después en Opciones globales.`
}

function ExtraOptionRow({
    option,
    groupIncluded,
    errorPrefix,
    errors,
    onChange,
}: {
    option: EditableExtraOption
    groupIncluded: boolean
    errorPrefix: string
    errors: DraftErrors
    onChange: (patch: Partial<EditableExtraOption>) => void
}) {
    const active = groupIncluded && option.included
    const name = option.name.trim() || 'extra sin nombre'
    const nameError = errors[`${errorPrefix}:name`]
    const priceError = errors[`${errorPrefix}:price`]
    const limitsError = errors[`${errorPrefix}:limits`]
    const missingPrice = active && !option.price.trim()
    const messages = [nameError, priceError, limitsError].filter(Boolean)

    return (
        <li>
            <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2.5 gap-y-1.5 sm:grid-cols-[auto_minmax(0,1fr)_6.5rem_4.5rem_4.5rem] sm:gap-x-2">
                <label className="flex items-center">
                    <span className="sr-only">Guardar {name}</span>
                    <Checkbox
                        checked={option.included}
                        disabled={!groupIncluded}
                        onChange={(event) => onChange({ included: event.target.checked })}
                    />
                </label>
                <input
                    value={option.name}
                    maxLength={EXTRA_OPTION_NAME_MAX_LENGTH}
                    disabled={!active}
                    aria-label={`Nombre del extra ${name}`}
                    aria-invalid={Boolean(nameError)}
                    onChange={(event) => onChange({ name: event.target.value })}
                    className={`${fieldBase} px-2.5 py-1.5 text-sm font-semibold ${nameError ? fieldError : fieldIdle} ${active ? '' : 'line-through decoration-[#A0ACBD]'}`}
                />
                {/* En celular, precio y límites van debajo del nombre, con su etiqueta. */}
                <div className="col-start-2 grid grid-cols-3 gap-2 sm:col-span-3 sm:col-start-3 sm:grid-cols-[6.5rem_4.5rem_4.5rem]">
                    <label className="block">
                        <span className={`mb-0.5 block sm:sr-only ${smallLabel}`}>Precio</span>
                        <span className="relative block">
                            <span
                                className={`pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm font-semibold ${missingPrice ? 'text-[#B54708]' : 'text-[#8996A9]'}`}
                            >
                                $
                            </span>
                            <input
                                value={option.price}
                                inputMode="numeric"
                                placeholder="—"
                                disabled={!active}
                                aria-label={`Precio de ${name}`}
                                aria-invalid={Boolean(priceError)}
                                onChange={(event) => onChange({ price: event.target.value })}
                                className={`${fieldBase} py-1.5 pl-6 pr-2.5 text-right text-sm font-bold tabular-nums ${
                                    priceError
                                        ? fieldError
                                        : missingPrice
                                          ? 'border-[#F0B35B] bg-[#FFF6E5]'
                                          : fieldIdle
                                }`}
                            />
                        </span>
                    </label>
                    <SelectionInput
                        label="Mín."
                        value={option.min}
                        disabled={!active}
                        invalid={Boolean(limitsError)}
                        ariaLabel={`Mínimo de ${name} por pedido`}
                        onChange={(min) => onChange({ min })}
                    />
                    <SelectionInput
                        label="Máx."
                        value={option.max}
                        disabled={!active}
                        invalid={Boolean(limitsError)}
                        ariaLabel={`Máximo de ${name} por pedido`}
                        onChange={(max) => onChange({ max })}
                    />
                </div>
            </div>
            {messages.length > 0 && (
                <p className="mt-1 pl-7 text-xs text-[#B42318]">{messages.join(' ')}</p>
            )}
            {!priceError && missingPrice && (
                <p className="mt-1 pl-7 text-xs font-semibold text-[#B54708]">
                    No se leyó el precio
                </p>
            )}
        </li>
    )
}

function SelectionInput({
    label,
    value,
    disabled,
    invalid,
    ariaLabel,
    onChange,
}: {
    label: string
    value: string
    disabled: boolean
    invalid: boolean
    ariaLabel: string
    onChange: (value: string) => void
}) {
    return (
        <label className="block">
            <span className={`mb-0.5 block sm:sr-only ${smallLabel}`}>{label}</span>
            <input
                type="number"
                min={0}
                max={EXTRA_SELECTIONS_MAX}
                step={1}
                inputMode="numeric"
                value={value}
                disabled={disabled}
                aria-label={ariaLabel}
                aria-invalid={invalid}
                onChange={(event) => onChange(event.target.value)}
                className={`${fieldBase} px-2 py-1.5 text-center text-sm font-bold tabular-nums ${invalid ? fieldError : fieldIdle}`}
            />
        </label>
    )
}
