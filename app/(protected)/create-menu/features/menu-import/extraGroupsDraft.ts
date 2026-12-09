import { payloadPositions, type DraftErrors, type EditableCategory } from './menuImportDraft'
import type { MenuImportPayload, ScannedMenuDraft } from './menuImport.types'

// Mismas reglas que el editor de opciones globales.
export const EXTRA_GROUP_NAME_MAX_LENGTH = 40
export const EXTRA_OPTION_NAME_MAX_LENGTH = 40
export const EXTRA_MAX_OPTIONS = 10
export const EXTRA_PRICE_MAX = 10_000
export const EXTRA_SELECTIONS_MAX = 10

/** Un extra en la revisión. Precio y límites son texto (lo que escribe el dueño). */
export type EditableExtraOption = {
    key: string
    included: boolean
    name: string
    price: string
    /** Cuántas veces como mínimo debe pedirlo el cliente (0 = opcional). */
    min: string
    /** Cuántas veces como máximo puede pedirlo el cliente. */
    max: string
}

export type EditableExtraGroup = {
    key: string
    included: boolean
    name: string
    /** Grupo global que ya existe: se le suman los extras nuevos y no se renombra. */
    existingGroupId: string | null
    existingOptions: string[]
    /** Categorías de la revisión a cuyos productos se asigna. */
    categoryKeys: string[]
    options: EditableExtraOption[]
}

export function toEditableExtraGroups(draft: ScannedMenuDraft): EditableExtraGroup[] {
    return (draft.extraGroups ?? []).map((group, groupIndex) => ({
        key: `x${groupIndex}`,
        included: true,
        name: group.name,
        existingGroupId: group.existingGroupId,
        existingOptions: group.existingOptions ?? [],
        categoryKeys: group.categories
            .filter((index) => draft.categories[index])
            .map((index) => `c${index}`),
        options: group.options.map((option, optionIndex) => ({
            key: `x${groupIndex}-o${optionIndex}`,
            included: true,
            name: option.name,
            price: option.price === null ? '' : formatExtraPrice(option.price),
            min: '0',
            max: '1',
        })),
    }))
}

function formatExtraPrice(price: number): string {
    return Number.isInteger(price) ? String(price) : price.toFixed(2)
}

/** "15", "$15" o "1,500" → 15 / 1500; `null` si no es un entero válido. */
export function parseExtraPrice(value: string): number | null {
    const normalized = value.replace(/[\s$]/g, '').replace(/,(?=\d{3}$)/, '')
    if (!/^\d+$/.test(normalized)) return null
    const price = Number(normalized)
    return price <= EXTRA_PRICE_MAX ? price : null
}

export function parseSelections(value: string): number | null {
    const trimmed = value.trim()
    if (!/^\d+$/.test(trimmed)) return null
    const count = Number(trimmed)
    return count <= EXTRA_SELECTIONS_MAX ? count : null
}

export function extraPriceError(price: string): string | null {
    const trimmed = price.trim()
    if (!trimmed) return 'Escribe el precio (0 si es gratis).'
    if (/[.,]\d{1,2}$/.test(trimmed.replace(/[\s$]/g, '')))
        return 'Usa un precio entero, sin centavos.'
    if (parseExtraPrice(trimmed) === null)
        return `Usa un precio entero de $0 a $${EXTRA_PRICE_MAX.toLocaleString('es-MX')}.`
    return null
}

export function extraLimitsError(option: EditableExtraOption): string | null {
    const min = parseSelections(option.min)
    const max = parseSelections(option.max)
    if (min === null || max === null) return `Mínimo y máximo van de 0 a ${EXTRA_SELECTIONS_MAX}.`
    if (max === 0) return 'El máximo debe ser al menos 1.'
    if (max < min) return 'El máximo no puede ser menor que el mínimo.'
    return null
}

/** Los extras marcados de un grupo que sí se crean (los que el grupo ya tiene no cuentan). */
export function newExtraOptions(group: EditableExtraGroup): EditableExtraOption[] {
    return group.options.filter((option) => option.included)
}

/** Productos marcados de las categorías elegidas para el grupo. */
export function extraGroupProducts(group: EditableExtraGroup, categories: EditableCategory[]) {
    const chosen = new Set(group.categoryKeys)
    return categories
        .filter((category) => chosen.has(category.key))
        .flatMap((category) => category.products.filter((product) => product.included))
}

export function validateExtraGroups(groups: EditableExtraGroup[]): DraftErrors {
    const errors: DraftErrors = {}
    for (const group of groups) {
        if (!group.included) continue
        const prefix = `extra:${group.key}`
        if (!group.existingGroupId) {
            const name = group.name.trim()
            if (!name) errors[`${prefix}:name`] = 'Escribe el nombre del grupo.'
            else if (name.length > EXTRA_GROUP_NAME_MAX_LENGTH)
                errors[`${prefix}:name`] = `Usa ${EXTRA_GROUP_NAME_MAX_LENGTH} caracteres o menos.`
        }
        const options = newExtraOptions(group)
        if (options.length === 0 && !group.existingGroupId)
            errors[`${prefix}:options`] = 'Marca al menos un extra.'
        else if (group.existingOptions.length + options.length > EXTRA_MAX_OPTIONS)
            errors[`${prefix}:options`] = group.existingOptions.length
                ? `El grupo ya tiene ${group.existingOptions.length} extras: caben ${Math.max(0, EXTRA_MAX_OPTIONS - group.existingOptions.length)} más.`
                : `Un grupo admite hasta ${EXTRA_MAX_OPTIONS} extras.`
        const seen = new Set(group.existingOptions.map(comparable))
        for (const option of options) {
            const name = option.name.trim()
            const key = `${prefix}:${option.key}`
            if (!name) errors[`${key}:name`] = 'Escribe el nombre del extra.'
            else if (name.length > EXTRA_OPTION_NAME_MAX_LENGTH)
                errors[`${key}:name`] = `Usa ${EXTRA_OPTION_NAME_MAX_LENGTH} caracteres o menos.`
            else if (seen.has(comparable(name)))
                errors[`${key}:name`] = 'Este extra ya está en el grupo.'
            else seen.add(comparable(name))
            const priceError = extraPriceError(option.price)
            if (priceError) errors[`${key}:price`] = priceError
            const limitsError = extraLimitsError(option)
            if (limitsError) errors[`${key}:limits`] = limitsError
        }
    }
    return errors
}

function comparable(value: string): string {
    return value
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLocaleLowerCase('es')
        .replace(/\s+/g, ' ')
        .trim()
}

export function extraGroupsPayload(
    groups: EditableExtraGroup[],
    categories: EditableCategory[],
): NonNullable<MenuImportPayload['extraGroups']> {
    const positions = payloadPositions(categories)
    return groups.flatMap((group) => {
        const options = newExtraOptions(group)
        const products = extraGroupProducts(group, categories).flatMap((product) => {
            const position = positions.get(product.key)
            return position ? [position] : []
        })
        // Un grupo existente sin extras nuevos solo se guarda si se asigna a algo.
        if (!group.included || (options.length === 0 && products.length === 0)) return []
        if (options.length === 0 && !group.existingGroupId) return []
        return [
            {
                name: group.name.trim(),
                existingGroupId: group.existingGroupId,
                options: options.map((option) => ({
                    name: option.name.trim(),
                    price: parseExtraPrice(option.price) ?? 0,
                    minSelections: parseSelections(option.min) ?? 0,
                    maxSelections: parseSelections(option.max) ?? 1,
                })),
                products,
            },
        ]
    })
}
