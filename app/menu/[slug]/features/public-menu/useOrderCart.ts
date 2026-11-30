'use client'

import { useMemo, useState } from 'react'
import type { CartLine, CartRemovedIngredient, CartSelection, PublicMenuProduct } from './types'
import type { PublicDiscountPrice } from './publicCatalog.types'

function getUnitPrice(product: PublicMenuProduct, selections: CartSelection[]) {
    return (
        (product.priceFinal ?? product.price_final ?? product.price) +
        selections.reduce((total, selection) => total + selection.price * selection.quantity, 0)
    )
}

function getLineKey(
    product: PublicMenuProduct,
    selections: CartSelection[],
    removedIngredients: CartRemovedIngredient[] = [],
) {
    // Mismo producto con otros ingredientes quitados = otro renglón; idéntico = se acumula.
    return [
        product.id,
        ...selections
            .map(
                (selection) =>
                    `${selection.kind ?? 'product-option'}:${selection.groupId ?? ''}:${selection.id}:${selection.quantity}`,
            )
            .sort(),
        ...removedIngredients.map((removed) => `without:${removed.ingredientId}`).sort(),
    ].join(':')
}

export type CartAddDetails = {
    /** Unidades a agregar (1 si se omite). */
    quantity?: number
    removedIngredients?: CartRemovedIngredient[]
}

/** `initialLines`: carrito que se retoma (borrador guardado u orden que se corrige). */
export function useOrderCart(initialLines?: CartLine[]) {
    const [lines, setLines] = useState<CartLine[]>(() => initialLines ?? [])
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
        const key = getLineKey(product, selections, removedIngredients)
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
                },
            ]
        })
    }

    function edit(key: string, selections: CartSelection[]) {
        setLines((current) => {
            const line = current.find((item) => item.key === key)
            if (!line) return current
            const nextKey = getLineKey(line.product, selections, line.removedIngredients)
            const nextLine = {
                ...line,
                key: nextKey,
                selections,
                unitPrice: getUnitPrice(line.product, selections),
            }
            const duplicate = current.find((item) => item.key === nextKey && item.key !== key)
            if (duplicate)
                return current
                    .filter((item) => item.key !== key && item.key !== nextKey)
                    .concat({ ...duplicate, quantity: duplicate.quantity + line.quantity })
            return current.map((item) => (item.key === key ? nextLine : item))
        })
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
        changeQuantity,
        clear,
        removeDiscounts,
        syncDiscounts,
    }
}
