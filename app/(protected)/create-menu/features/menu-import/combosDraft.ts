import {
    payloadPositions,
    type DraftErrors,
    type EditableCategory,
    type EditableProduct,
} from './menuImportDraft'
import type { MenuImportPayload, ScannedMenuDraft } from './menuImport.types'
import {
    COMBO_GROUP_CHOICES_MAX,
    COMBO_INCLUDED_PRODUCTS_MAX,
    COMBO_OPTION_GROUPS_MAX,
    COMBO_OPTION_GROUP_NAME_MAX_LENGTH,
} from '../../description-limits'

// Mismas reglas que el editor de combos del panel.
export const COMBO_MAX_ITEMS = COMBO_INCLUDED_PRODUCTS_MAX
export const COMBO_MAX_QUANTITY = 10
export const COMBO_MAX_GROUPS = COMBO_OPTION_GROUPS_MAX
export const COMBO_MIN_CHOICES = 2
export const COMBO_MAX_CHOICES = COMBO_GROUP_CHOICES_MAX
export const COMBO_GROUP_NAME_MAX = COMBO_OPTION_GROUP_NAME_MAX_LENGTH

/** Algo que incluye el combo. La cantidad es texto (lo que escribe el dueño). */
export type EditableComboItem = {
    key: string
    /** Como se leyó en el menú; `null` si lo agregó el dueño. */
    readName: string | null
    /** Producto de la revisión que incluye; `null` mientras no se elige. */
    productKey: string | null
    quantity: string
}

/** Una opción que el cliente puede elegir dentro de un grupo. */
export type EditableComboOption = {
    key: string
    /** Como se leyó en el menú; `null` si la agregó el dueño. */
    readName: string | null
    productKey: string | null
}

/** El cliente elige una opción de este grupo ("Papas: francesa o gajo"). */
export type EditableComboGroup = {
    key: string
    name: string
    options: EditableComboOption[]
}

/** Un producto que parece combo. Si se desmarca, se guarda como producto normal. */
export type EditableCombo = {
    key: string
    included: boolean
    /** El producto de la revisión que es el combo. */
    productKey: string
    items: EditableComboItem[]
    groups: EditableComboGroup[]
}

export function toEditableCombos(draft: ScannedMenuDraft): EditableCombo[] {
    const exists = (ref: { categoryIndex: number; productIndex: number }) =>
        Boolean(draft.categories[ref.categoryIndex]?.products[ref.productIndex])
    return (draft.combos ?? []).flatMap((combo, comboIndex) => {
        if (!exists(combo.product)) return []
        const items = combo.items.map((item, itemIndex) => ({
            key: `k${comboIndex}-i${itemIndex}`,
            readName: item.name,
            productKey: item.product && exists(item.product) ? refKey(item.product) : null,
            quantity: String(item.quantity),
        }))
        const groups = (combo.optionGroups ?? []).map((group, groupIndex) => ({
            key: `k${comboIndex}-g${groupIndex}`,
            name: group.name,
            options: group.options.map((option, optionIndex) => ({
                key: `k${comboIndex}-g${groupIndex}-o${optionIndex}`,
                readName: option.name,
                productKey:
                    option.product && exists(option.product) ? refKey(option.product) : null,
            })),
        }))
        if (items.length === 0 && groups.length === 0) return []
        return [
            {
                key: `k${comboIndex}`,
                included: true,
                productKey: refKey(combo.product),
                items,
                groups,
            },
        ]
    })
}

function refKey(ref: { categoryIndex: number; productIndex: number }) {
    return `c${ref.categoryIndex}-p${ref.productIndex}`
}

/** Productos marcados por clave, para mostrar nombres y saber cuáles se guardan. */
export function includedProducts(categories: EditableCategory[]): Map<string, EditableProduct> {
    return new Map(
        categories.flatMap((category) =>
            category.products
                .filter((product) => product.included)
                .map((product) => [product.key, product] as const),
        ),
    )
}

/** Un combo se guarda si está marcado y su producto también. */
export function savesCombo(combo: EditableCombo, products: Map<string, EditableProduct>): boolean {
    return combo.included && products.has(combo.productKey)
}

/** Claves de los productos que se van a guardar como combo. */
export function savedComboKeys(
    combos: EditableCombo[],
    categories: EditableCategory[],
): Set<string> {
    const products = includedProducts(categories)
    return new Set(
        combos.filter((combo) => savesCombo(combo, products)).map((combo) => combo.productKey),
    )
}

/** "2" → 2; `null` si no es un entero de 1 al máximo. */
export function parseComboQuantity(value: string): number | null {
    const trimmed = value.trim()
    if (!/^\d+$/.test(trimmed)) return null
    const quantity = Number(trimmed)
    return quantity >= 1 && quantity <= COMBO_MAX_QUANTITY ? quantity : null
}

export function validateCombos(
    combos: EditableCombo[],
    categories: EditableCategory[],
): DraftErrors {
    const errors: DraftErrors = {}
    const products = includedProducts(categories)
    const comboKeys = savedComboKeys(combos, categories)
    for (const combo of combos) {
        if (!savesCombo(combo, products)) continue
        const prefix = `combo:${combo.key}`
        if (combo.items.length === 0)
            errors[`${prefix}:items`] = 'Agrega al menos un producto que siempre venga incluido.'
        else if (combo.items.length > COMBO_MAX_ITEMS)
            errors[`${prefix}:items`] = `Un combo incluye hasta ${COMBO_MAX_ITEMS} productos.`
        // Como en el panel: un producto no puede ser incluido y opción, ni repetirse en grupos.
        const included = new Set<string>()
        const offered = new Set<string>()
        const problem = (productKey: string | null) => {
            if (!productKey) return 'Elige el producto o quítalo.'
            if (productKey === combo.productKey) return 'El combo no puede incluirse a sí mismo.'
            if (!products.has(productKey))
                return 'Ese producto está desmarcado: márcalo o elige otro.'
            if (comboKeys.has(productKey)) return 'Un combo no puede incluir otro combo.'
            return null
        }
        for (const item of combo.items) {
            const key = `${prefix}:${item.key}`
            const itemProblem = problem(item.productKey)
            if (itemProblem) errors[`${key}:product`] = itemProblem
            else if (included.has(item.productKey!))
                errors[`${key}:product`] = 'Ya está en el combo: sube su cantidad.'
            if (item.productKey) included.add(item.productKey)
            if (parseComboQuantity(item.quantity) === null)
                errors[`${key}:quantity`] = `Usa una cantidad de 1 a ${COMBO_MAX_QUANTITY}.`
        }
        if (combo.groups.length > COMBO_MAX_GROUPS)
            errors[`${prefix}:groups`] =
                `Un combo puede tener hasta ${COMBO_MAX_GROUPS} grupos de opciones.`
        for (const group of combo.groups) {
            const key = `${prefix}:${group.key}`
            const name = group.name.trim()
            if (!name) errors[`${key}:name`] = 'Escribe el nombre del grupo, por ejemplo: Papas.'
            else if (name.length > COMBO_GROUP_NAME_MAX)
                errors[`${key}:name`] = `Usa ${COMBO_GROUP_NAME_MAX} caracteres o menos.`
            if (group.options.length < COMBO_MIN_CHOICES)
                errors[`${key}:options`] =
                    'Agrega al menos dos opciones para que el cliente pueda elegir.'
            else if (group.options.length > COMBO_MAX_CHOICES)
                errors[`${key}:options`] = `Cada grupo admite hasta ${COMBO_MAX_CHOICES} opciones.`
            for (const option of group.options) {
                const optionKey = `${key}:${option.key}:product`
                const optionProblem = problem(option.productKey)
                if (optionProblem) errors[optionKey] = optionProblem
                else if (included.has(option.productKey!))
                    errors[optionKey] = 'Ya viene incluido en el combo: no puede ser opción.'
                else if (offered.has(option.productKey!))
                    errors[optionKey] = 'Ya es opción en este combo.'
                if (option.productKey) offered.add(option.productKey)
            }
        }
    }
    return errors
}

/** Los combos que se guardan, con posiciones del payload (que omite lo desmarcado). */
export function combosPayload(
    combos: EditableCombo[],
    categories: EditableCategory[],
): NonNullable<MenuImportPayload['combos']> {
    const positions = payloadPositions(categories)
    const products = includedProducts(categories)
    return combos.flatMap((combo) => {
        const product = positions.get(combo.productKey)
        if (!product || !savesCombo(combo, products)) return []
        const items = combo.items.flatMap((item) => {
            const position = item.productKey ? positions.get(item.productKey) : undefined
            const quantity = parseComboQuantity(item.quantity)
            return position && quantity !== null ? [{ product: position, quantity }] : []
        })
        const optionGroups = combo.groups.map((group) => ({
            name: group.name.trim(),
            products: group.options.flatMap((option) => {
                const position = option.productKey ? positions.get(option.productKey) : undefined
                return position ? [position] : []
            }),
        }))
        if (items.length === 0) return []
        return [optionGroups.length > 0 ? { product, items, optionGroups } : { product, items }]
    })
}
