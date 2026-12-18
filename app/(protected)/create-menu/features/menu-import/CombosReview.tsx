'use client'

import { motion } from 'motion/react'
import { ChevronDown, Plus, X } from 'lucide-react'
import { Checkbox } from '@/app/components/ui/Checkbox'
import type { DraftErrors, EditableCategory } from './menuImportDraft'
import {
    COMBO_GROUP_NAME_MAX,
    COMBO_MAX_CHOICES,
    COMBO_MAX_GROUPS,
    COMBO_MAX_ITEMS,
    COMBO_MAX_QUANTITY,
    includedProducts,
    savedComboKeys,
    type EditableCombo,
    type EditableComboGroup,
    type EditableComboItem,
    type EditableComboOption,
} from './combosDraft'

const SPRING = { type: 'spring', stiffness: 420, damping: 32 } as const

const fieldBase =
    'w-full rounded-lg border bg-white text-[#243556] outline-none transition placeholder:text-[#A0ACBD] focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 disabled:cursor-not-allowed disabled:bg-transparent'
const fieldIdle = 'border-[#E3EAF4] hover:border-[#C9D7EA]'
const fieldError = 'border-[#E5484D] focus:border-[#B42318] focus:ring-[#B42318]/10'
const smallLabel = 'text-[11px] font-bold uppercase tracking-[.1em] text-[#8996A9]'

export type ComboChange = (key: string, patch: Partial<EditableCombo>) => void

type CombosReviewProps = {
    combos: EditableCombo[]
    categories: EditableCategory[]
    errors: DraftErrors
    position: number
    reducedMotion: boolean
    onChange: ComboChange
}

/**
 * Productos que parecen combos ("Combo 1: hamburguesa + papas + refresco"). El dueño confirma
 * cada uno y qué productos incluye; si lo desmarca, se guarda como un producto normal.
 */
export function CombosReview({
    combos,
    categories,
    errors,
    position,
    reducedMotion,
    onChange,
}: CombosReviewProps) {
    const products = includedProducts(categories)
    const comboKeys = savedComboKeys(combos, categories)
    const allProducts = new Map(
        categories.flatMap((category) =>
            category.products.map((product) => [product.key, product] as const),
        ),
    )
    const categoryOf = new Map(
        categories.flatMap((category) =>
            category.products.map((product) => [product.key, category] as const),
        ),
    )

    return (
        <motion.section
            aria-label="Combos"
            data-testid="menu-import-combos"
            initial={reducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: 0.08 + Math.min(position * 0.07, 0.45) }}
            className="rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_14px_34px_-30px_rgba(16,34,74,.6)]"
        >
            <header className="rounded-t-2xl border-b border-[#E8EEF6] bg-[#FBFCFE] px-3.5 py-3.5 sm:px-4">
                <h3 className="font-display text-lg tracking-[-.03em] text-[#10224A]">Combos</h3>
                <p className="mt-1.5 text-xs leading-5 text-[#62718A]">
                    Estos productos parecen combos. Revisa qué incluye cada uno, cuántos y qué puede
                    elegir el cliente; se guardan como combos. Si alguno no es combo, desmárcalo y
                    se guarda como un producto normal.
                </p>
            </header>

            <ul>
                {combos.map((combo) => {
                    const product = allProducts.get(combo.productKey)
                    if (!product) return null
                    return (
                        <ComboItem
                            key={combo.key}
                            combo={combo}
                            name={product.name.trim() || 'Producto sin nombre'}
                            price={product.price.trim()}
                            categoryName={categoryOf.get(combo.productKey)?.name.trim() ?? ''}
                            productIncluded={products.has(combo.productKey)}
                            categories={categories}
                            comboKeys={comboKeys}
                            errors={errors}
                            onChange={onChange}
                        />
                    )
                })}
            </ul>
        </motion.section>
    )
}

function ComboItem({
    combo,
    name,
    price,
    categoryName,
    productIncluded,
    categories,
    comboKeys,
    errors,
    onChange,
}: {
    combo: EditableCombo
    name: string
    price: string
    categoryName: string
    productIncluded: boolean
    categories: EditableCategory[]
    comboKeys: Set<string>
    errors: DraftErrors
    onChange: ComboChange
}) {
    const prefix = `combo:${combo.key}`
    const active = combo.included && productIncluded
    const itemsError = errors[`${prefix}:items`]
    const canAdd = combo.items.length < COMBO_MAX_ITEMS
    const groupsError = errors[`${prefix}:groups`]
    const canAddGroup = combo.groups.length < COMBO_MAX_GROUPS
    const newKey = (suffix: string) => `${combo.key}-${suffix}${Date.now().toString(36)}`

    const setItem = (itemKey: string, patch: Partial<EditableComboItem>) =>
        onChange(combo.key, {
            items: combo.items.map((item) => (item.key === itemKey ? { ...item, ...patch } : item)),
        })
    const removeItem = (itemKey: string) =>
        onChange(combo.key, { items: combo.items.filter((item) => item.key !== itemKey) })
    const addItem = () =>
        onChange(combo.key, {
            items: [
                ...combo.items,
                { key: newKey('n'), readName: null, productKey: null, quantity: '1' },
            ],
        })
    const setGroup = (groupKey: string, patch: Partial<EditableComboGroup>) =>
        onChange(combo.key, {
            groups: combo.groups.map((group) =>
                group.key === groupKey ? { ...group, ...patch } : group,
            ),
        })
    const removeGroup = (groupKey: string) =>
        onChange(combo.key, { groups: combo.groups.filter((group) => group.key !== groupKey) })
    // Un grupo nuevo empieza con dos opciones vacías: es lo mínimo para que el cliente elija.
    const addGroup = () =>
        onChange(combo.key, {
            groups: [
                ...combo.groups,
                {
                    key: newKey('g'),
                    name: '',
                    options: ['a', 'b'].map((suffix) => ({
                        key: newKey(`o${suffix}`),
                        readName: null,
                        productKey: null,
                    })),
                },
            ],
        })

    // Lo que se puede incluir: productos marcados que no son el combo ni otro combo.
    const groups = categories
        .map((category) => ({
            key: category.key,
            name: category.name.trim() || 'Categoría sin nombre',
            products: category.products.filter(
                (product) =>
                    product.included &&
                    product.key !== combo.productKey &&
                    !comboKeys.has(product.key),
            ),
        }))
        .filter((group) => group.products.length > 0)

    return (
        <li
            className={`border-b border-[#EEF2F8] px-3.5 py-3.5 last:border-b-0 sm:px-4 ${active ? '' : 'bg-[#FAFBFD]'}`}
        >
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
                <label className="flex items-start pt-0.5">
                    <span className="sr-only">Guardar {name} como combo</span>
                    <Checkbox
                        checked={combo.included}
                        disabled={!productIncluded}
                        onChange={(event) =>
                            onChange(combo.key, { included: event.target.checked })
                        }
                    />
                </label>
                <div className="min-w-0 space-y-3">
                    <div>
                        <p className="flex flex-wrap items-baseline gap-x-2 text-sm font-bold text-[#10224A]">
                            <span className="min-w-0 break-words">{name}</span>
                            {price && <span className="tabular-nums text-[#4D5D78]">${price}</span>}
                        </p>
                        <p className="mt-0.5 text-xs leading-5 text-[#62718A]">
                            {!productIncluded
                                ? 'Este producto está desmarcado arriba: no se guarda.'
                                : combo.included
                                  ? `Se guarda como combo${categoryName ? ` en ${categoryName}` : ''}.`
                                  : 'Se guarda como producto normal, sin combo.'}
                        </p>
                    </div>

                    {active && (
                        <div>
                            <p className={`mb-1.5 ${smallLabel}`}>
                                Incluye{' '}
                                <span className="font-semibold normal-case tracking-normal">
                                    · hasta {COMBO_MAX_ITEMS} productos, {COMBO_MAX_QUANTITY} de
                                    cada uno
                                </span>
                            </p>
                            <ul className="space-y-2">
                                {combo.items.map((item) => (
                                    <ComboItemRow
                                        key={item.key}
                                        item={item}
                                        groups={groups}
                                        errorPrefix={`${prefix}:${item.key}`}
                                        errors={errors}
                                        onChange={(patch) => setItem(item.key, patch)}
                                        onRemove={() => removeItem(item.key)}
                                    />
                                ))}
                            </ul>
                            {itemsError && (
                                <p className="mt-1.5 text-xs text-[#B42318]" data-invalid>
                                    {itemsError}
                                </p>
                            )}
                            {canAdd && (
                                <button
                                    type="button"
                                    onClick={addItem}
                                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-bold text-[#2451C5] transition hover:bg-[#EEF3FF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                                >
                                    <Plus className="size-3.5" aria-hidden="true" />
                                    Agregar producto
                                </button>
                            )}
                        </div>
                    )}

                    {active && (
                        <div>
                            <p className={`mb-1.5 ${smallLabel}`}>El cliente elige</p>
                            {combo.groups.length === 0 && (
                                <p className="text-xs leading-5 text-[#62718A]">
                                    Sin opciones. Agrega un grupo si el cliente escoge algo, por
                                    ejemplo papas a la francesa o papas gajo.
                                </p>
                            )}
                            <ul className="space-y-2.5">
                                {combo.groups.map((group) => (
                                    <ComboGroupBox
                                        key={group.key}
                                        group={group}
                                        groups={groups}
                                        errorPrefix={`${prefix}:${group.key}`}
                                        errors={errors}
                                        newKey={newKey}
                                        onChange={(patch) => setGroup(group.key, patch)}
                                        onRemove={() => removeGroup(group.key)}
                                    />
                                ))}
                            </ul>
                            {groupsError && (
                                <p className="mt-1.5 text-xs text-[#B42318]" data-invalid>
                                    {groupsError}
                                </p>
                            )}
                            {canAddGroup && (
                                <button
                                    type="button"
                                    onClick={addGroup}
                                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-bold text-[#2451C5] transition hover:bg-[#EEF3FF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                                >
                                    <Plus className="size-3.5" aria-hidden="true" />
                                    Agregar grupo de opciones
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </li>
    )
}

type ProductGroup = {
    key: string
    name: string
    products: EditableCategory['products']
}

function ComboItemRow({
    item,
    groups,
    errorPrefix,
    errors,
    onChange,
    onRemove,
}: {
    item: EditableComboItem
    groups: ProductGroup[]
    errorPrefix: string
    errors: DraftErrors
    onChange: (patch: Partial<EditableComboItem>) => void
    onRemove: () => void
}) {
    const productError = errors[`${errorPrefix}:product`]
    const quantityError = errors[`${errorPrefix}:quantity`]
    const chosen = groups
        .flatMap((group) => group.products)
        .find((product) => product.key === item.productKey)
    const label = chosen?.name.trim() || item.readName || 'producto'
    // Se avisa qué decía el menú cuando no es igual al producto elegido ("papas" → "Papas fritas").
    const showRead =
        item.readName !== null && (!chosen || comparable(chosen.name) !== comparable(item.readName))
    const messages = [productError, quantityError].filter(Boolean)

    return (
        <li>
            <div className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-2">
                <label className="block">
                    <span className="sr-only">Cantidad de {label}</span>
                    <span className="relative block">
                        <input
                            value={item.quantity}
                            inputMode="numeric"
                            maxLength={2}
                            aria-invalid={Boolean(quantityError)}
                            onChange={(event) =>
                                onChange({ quantity: event.target.value.replace(/\D/g, '') })
                            }
                            className={`${fieldBase} py-2 pl-2 pr-5 text-center text-sm font-bold tabular-nums ${quantityError ? fieldError : fieldIdle}`}
                        />
                        <span
                            className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-[#A0ACBD]"
                            aria-hidden="true"
                        >
                            ×
                        </span>
                    </span>
                </label>
                <ProductSelect
                    label="Producto incluido"
                    productKey={item.productKey}
                    readName={item.readName}
                    chosen={Boolean(chosen)}
                    groups={groups}
                    invalid={Boolean(productError)}
                    onChange={(productKey) => onChange({ productKey })}
                />
                <button
                    type="button"
                    onClick={onRemove}
                    aria-label={`Quitar ${label} del combo`}
                    className="grid size-9 place-items-center rounded-lg text-[#8996A9] transition hover:bg-[#F2F5FA] hover:text-[#B42318] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                >
                    <X className="size-4" aria-hidden="true" />
                </button>
            </div>
            {showRead && (
                <p className="mt-1 pl-[4.25rem] text-xs text-[#62718A]">
                    En el menú: «{item.readName}»
                    {!chosen && !item.productKey && ' — no lo encontramos como producto'}
                </p>
            )}
            {messages.length > 0 && (
                <p className="mt-1 pl-[4.25rem] text-xs text-[#B42318]">{messages.join(' ')}</p>
            )}
        </li>
    )
}

function ComboGroupBox({
    group,
    groups,
    errorPrefix,
    errors,
    newKey,
    onChange,
    onRemove,
}: {
    group: EditableComboGroup
    groups: ProductGroup[]
    errorPrefix: string
    errors: DraftErrors
    newKey: (suffix: string) => string
    onChange: (patch: Partial<EditableComboGroup>) => void
    onRemove: () => void
}) {
    const nameError = errors[`${errorPrefix}:name`]
    const optionsError = errors[`${errorPrefix}:options`]
    const label = group.name.trim() || 'grupo sin nombre'
    const setOption = (optionKey: string, patch: Partial<EditableComboOption>) =>
        onChange({
            options: group.options.map((option) =>
                option.key === optionKey ? { ...option, ...patch } : option,
            ),
        })

    return (
        <li className="rounded-xl border border-[#E8EEF6] bg-[#FBFCFE] p-2.5">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <label className="block min-w-0">
                    <span className="sr-only">Nombre del grupo</span>
                    <input
                        value={group.name}
                        maxLength={COMBO_GROUP_NAME_MAX}
                        placeholder="Nombre del grupo, por ejemplo: Papas"
                        aria-invalid={Boolean(nameError)}
                        onChange={(event) => onChange({ name: event.target.value })}
                        className={`${fieldBase} px-2.5 py-2 text-sm font-bold ${nameError ? fieldError : fieldIdle}`}
                    />
                </label>
                <button
                    type="button"
                    onClick={onRemove}
                    aria-label={`Quitar grupo ${label}`}
                    className="grid size-9 place-items-center rounded-lg text-[#8996A9] transition hover:bg-[#F2F5FA] hover:text-[#B42318] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                >
                    <X className="size-4" aria-hidden="true" />
                </button>
            </div>
            {nameError && (
                <p className="mt-1 text-xs text-[#B42318]" data-invalid>
                    {nameError}
                </p>
            )}
            <p className="mb-1.5 mt-2.5 text-xs text-[#62718A]">
                Elige uno · de 2 a {COMBO_MAX_CHOICES} opciones
            </p>
            <ul className="space-y-2">
                {group.options.map((option) => {
                    const productError = errors[`${errorPrefix}:${option.key}:product`]
                    const chosen = groups
                        .flatMap((productGroup) => productGroup.products)
                        .find((product) => product.key === option.productKey)
                    const optionLabel = chosen?.name.trim() || option.readName || 'opción'
                    const showRead =
                        option.readName !== null &&
                        (!chosen || comparable(chosen.name) !== comparable(option.readName))
                    return (
                        <li key={option.key}>
                            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                                <ProductSelect
                                    label={`Opción de ${label}`}
                                    productKey={option.productKey}
                                    readName={option.readName}
                                    chosen={Boolean(chosen)}
                                    groups={groups}
                                    invalid={Boolean(productError)}
                                    onChange={(productKey) => setOption(option.key, { productKey })}
                                />
                                <button
                                    type="button"
                                    onClick={() =>
                                        onChange({
                                            options: group.options.filter(
                                                (item) => item.key !== option.key,
                                            ),
                                        })
                                    }
                                    aria-label={`Quitar opción ${optionLabel}`}
                                    className="grid size-9 place-items-center rounded-lg text-[#8996A9] transition hover:bg-[#F2F5FA] hover:text-[#B42318] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                                >
                                    <X className="size-4" aria-hidden="true" />
                                </button>
                            </div>
                            {showRead && (
                                <p className="mt-1 text-xs text-[#62718A]">
                                    En el menú: «{option.readName}»
                                    {!chosen &&
                                        !option.productKey &&
                                        ' — no lo encontramos como producto'}
                                </p>
                            )}
                            {productError && (
                                <p className="mt-1 text-xs text-[#B42318]" data-invalid>
                                    {productError}
                                </p>
                            )}
                        </li>
                    )
                })}
            </ul>
            {optionsError && (
                <p className="mt-1.5 text-xs text-[#B42318]" data-invalid>
                    {optionsError}
                </p>
            )}
            {group.options.length < COMBO_MAX_CHOICES && (
                <button
                    type="button"
                    onClick={() =>
                        onChange({
                            options: [
                                ...group.options,
                                { key: newKey('o'), readName: null, productKey: null },
                            ],
                        })
                    }
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-xs font-bold text-[#2451C5] transition hover:bg-[#EEF3FF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                >
                    <Plus className="size-3.5" aria-hidden="true" />
                    Agregar opción
                </button>
            )}
        </li>
    )
}

/** Lista de productos de la revisión por categoría, para lo incluido y las opciones. */
function ProductSelect({
    label,
    productKey,
    readName,
    chosen,
    groups,
    invalid,
    onChange,
}: {
    label: string
    productKey: string | null
    readName: string | null
    chosen: boolean
    groups: ProductGroup[]
    invalid: boolean
    onChange: (productKey: string | null) => void
}) {
    return (
        <label className="block min-w-0">
            <span className="sr-only">{label}</span>
            <span className="relative block">
                <select
                    value={productKey ?? ''}
                    aria-invalid={invalid}
                    onChange={(event) => onChange(event.target.value || null)}
                    className={`${fieldBase} cursor-pointer appearance-none truncate py-2 pl-2.5 pr-8 text-sm font-semibold ${invalid ? fieldError : productKey ? fieldIdle : 'border-[#F0B35B] bg-[#FFF6E5]'}`}
                >
                    <option value="">Elige un producto…</option>
                    {/* Si lo elegido ya no está disponible (desmarcado, es combo), se sigue mostrando. */}
                    {productKey && !chosen && (
                        <option value={productKey}>{readName ?? 'Producto no disponible'}</option>
                    )}
                    {groups.map((group) => (
                        <optgroup key={group.key} label={group.name}>
                            {group.products.map((product) => (
                                <option key={product.key} value={product.key}>
                                    {product.name.trim() || 'Producto sin nombre'}
                                </option>
                            ))}
                        </optgroup>
                    ))}
                </select>
                <ChevronDown
                    className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-[#65738A]"
                    aria-hidden="true"
                />
            </span>
        </label>
    )
}

function comparable(value: string): string {
    return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('es').trim()
}
