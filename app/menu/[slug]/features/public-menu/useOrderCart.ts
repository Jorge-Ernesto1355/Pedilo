'use client'

import { useMemo, useRef, useState } from 'react'
import type { CartLine, CartRemovedIngredient, CartSelection, PublicMenuProduct } from './types'
import type { PublicDiscountPrice } from './publicCatalog.types'

function getUnitPrice(product: PublicMenuProduct, selections: CartSelection[]) {
    return (
        (product.priceFinal ?? product.price_final ?? product.price) +
        selections.reduce((total, selection) => total + selection.price * selection.quantity, 0)
    )
}

/** Comentario de cocina de un renglón: máximo de caracteres (igual que el servidor). */
export const CART_NOTE_MAX_LENGTH = 50

export function normalizeCartNote(note: string | undefined) {
    return (note ?? '').replace(/\s+/g, ' ').trim().slice(0, CART_NOTE_MAX_LENGTH)
}

function getLineKey(
    product: PublicMenuProduct,
    selections: CartSelection[],
    removedIngredients: CartRemovedIngredient[] = [],
    note = '',
) {
    // Mismo producto con otros ingredientes quitados u otro comentario = otro renglón;
    // idéntico = se acumula.
    return [
        product.id,
        ...selections
            .map(
                (selection) =>
                    `${selection.kind ?? 'product-option'}:${selection.groupId ?? ''}:${selection.id}:${selection.quantity}`,
            )
            .sort(),
        ...removedIngredients.map((removed) => `without:${removed.ingredientId}`).sort(),
        ...(note ? [`note:${note.toLowerCase()}`] : []),
    ].join(':')
}

export type CartAddDetails = {
    /** Unidades a agregar (1 si se omite). */
    quantity?: number
    removedIngredients?: CartRemovedIngredient[]
    /** Comentario de cocina. Al editar, omitido conserva el que tenía; vacío lo quita. */
    note?: string
    /**
     * Toque rápido ("+" de la tarjeta, sin modal). Con `separateLines`, solo los toques rápidos
     * seguidos se suman a la misma línea.
     */
    quick?: boolean
}

/** Con `separateLines`: tiempo máximo entre toques rápidos para sumarlos a la misma línea. */
export const QUICK_ADD_MERGE_MS = 1_000

export type OrderCartOptions = {
    /**
     * El mismo producto puede ir en varias líneas (2 gyozas y otras 2 gyozas): cada agregado es
     * una línea nueva y la cantidad solo sube con su selector. Excepción: en la captura del
     * restaurante, toques rápidos (`quick`) seguidos del mismo producto con menos de
     * `QUICK_ADD_MERGE_MS` entre ellos suman a esa línea. Editar una línea nunca la junta con
     * otra. Sin esta opción lo idéntico se acumula en una sola línea.
     */
    separateLines?: boolean
}

let lineSequence = 0
function uniqueLineKey(signature: string) {
    lineSequence += 1
    return `${signature}#${Date.now().toString(36)}${lineSequence.toString(36)}`
}

/** `initialLines`: carrito que se retoma (borrador guardado u orden que se corrige). */
export function useOrderCart(initialLines?: CartLine[], options: OrderCartOptions = {}) {
    const separateLines = options.separateLines ?? false
    const [lines, setLines] = useState<CartLine[]>(() => initialLines ?? [])
    // Último toque rápido: a qué línea fue y cuándo, para sumar el siguiente si llega pronto.
    const lastQuickAdd = useRef<{ signature: string; key: string; at: number } | null>(null)
    const totalItems = useMemo(
        () => lines.reduce((total, line) => total + line.quantity, 0),
        [lines],
    )
    const total = useMemo(
        () => lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
        [lines],
    )

    function add(
        product: PublicMenuProduct,
        selections: CartSelection[] = [],
        details: CartAddDetails = {},
    ) {
        const quantity = Math.max(1, Math.floor(details.quantity ?? 1))
        const removedIngredients = details.removedIngredients ?? []
        const note = normalizeCartNote(details.note)
        const signature = getLineKey(product, selections, removedIngredients, note)
        let key = signature
        if (separateLines) {
            const now = Date.now()
            const last = lastQuickAdd.current
            const continuesLast =
                details.quick === true &&
                last !== null &&
                last.signature === signature &&
                now - last.at <= QUICK_ADD_MERGE_MS
            key = continuesLast ? last.key : uniqueLineKey(signature)
            // Cualquier agregado que no sea un toque rápido corta la racha.
            lastQuickAdd.current = details.quick ? { signature, key, at: now } : null
        }
        const unitPrice = getUnitPrice(product, selections)
        setLines((current) => {
            const existing = current.find((line) => line.key === key)
            if (existing)
                return current.map((line) =>
                    line.key === key ? { ...line, quantity: line.quantity + quantity } : line,
                )
            return [
                ...current,
                {
                    key,
                    product,
                    quantity,
                    selections,
                    unitPrice,
                    ...(removedIngredients.length > 0 ? { removedIngredients } : {}),
                    ...(note ? { note } : {}),
                },
            ]
        })
    }

    /**
     * Cambia un renglón ya agregado. Sin `details` solo cambian las selecciones (menú público);
     * la captura del restaurante también manda la cantidad y los ingredientes quitados.
     */
    function edit(key: string, selections: CartSelection[], details: CartAddDetails = {}) {
        // Una línea editada ya no es "la del último toque": el siguiente toque va aparte.
        if (lastQuickAdd.current?.key === key) lastQuickAdd.current = null
        setLines((current) => {
            const line = current.find((item) => item.key === key)
            if (!line) return current
            const removedIngredients = details.removedIngredients ?? line.removedIngredients ?? []
            const quantity =
                details.quantity === undefined
                    ? line.quantity
                    : Math.max(1, Math.floor(details.quantity))
            const note =
                details.note === undefined ? (line.note ?? '') : normalizeCartNote(details.note)
            const signature = getLineKey(line.product, selections, removedIngredients, note)
            // Con líneas separadas la línea conserva su identidad y nunca se junta con otra.
            const nextKey = separateLines ? key : signature
            const nextLine: CartLine = {
                ...line,
                key: nextKey,
                selections,
                quantity,
                unitPrice: getUnitPrice(line.product, selections),
                removedIngredients,
                note,
            }
            if (removedIngredients.length === 0) delete nextLine.removedIngredients
            if (!note) delete nextLine.note
            const duplicate = current.find((item) => item.key === nextKey && item.key !== key)
            if (duplicate)
                return current
                    .filter((item) => item.key !== key && item.key !== nextKey)
                    .concat({ ...duplicate, quantity: duplicate.quantity + quantity })
            return current.map((item) => (item.key === key ? nextLine : item))
        })
    }

    /** Quita el renglón completo, sin importar su cantidad. */
    function remove(key: string) {
        setLines((current) => current.filter((line) => line.key !== key))
    }

    function changeQuantity(key: string, delta: number) {
        setLines((current) =>
            current.flatMap((line) =>
                line.key === key && line.quantity + delta <= 0
                    ? []
                    : line.key === key
                      ? [{ ...line, quantity: line.quantity + delta }]
                      : [line],
            ),
        )
    }

    function clear() {
        lastQuickAdd.current = null
        setLines([])
    }

    function removeDiscounts() {
        setLines((current) =>
            current.map((line) => {
                const product = {
                    ...line.product,
                    discount: null,
                    priceOriginal: undefined,
                    priceFinal: undefined,
                    price_original: undefined,
                    price_final: undefined,
                }
                return { ...line, product, unitPrice: getUnitPrice(product, line.selections) }
            }),
        )
    }

    function syncDiscounts(discounts: PublicDiscountPrice[]) {
        const discountByProduct = new Map(
            discounts.map((discount) => [discount.productId, discount]),
        )
        setLines((current) =>
            current.map((line) => {
                const currentDiscount = discountByProduct.get(line.product.id)
                const product = currentDiscount
                    ? { ...line.product, ...currentDiscount }
                    : {
                          ...line.product,
                          discount: null,
                          priceOriginal: undefined,
                          priceFinal: undefined,
                          price_original: undefined,
                          price_final: undefined,
                      }
                return { ...line, product, unitPrice: getUnitPrice(product, line.selections) }
            }),
        )
    }

    return {
        lines,
        totalItems,
        total,
        add,
        edit,
        remove,
        changeQuantity,
        clear,
        removeDiscounts,
        syncDiscounts,
    }
}
