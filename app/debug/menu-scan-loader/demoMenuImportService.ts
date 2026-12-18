import { ApiError } from '@/app/auth/lib/client/api-error'
import type { MenuImportService } from '@/app/(protected)/create-menu/features/menu-import/menuImportService'
import type {
    MenuImportPayload,
    MenuImportResult,
    ProductRef,
    ScannedMenuDraft,
} from '@/app/(protected)/create-menu/features/menu-import/menuImport.types'
import {
    DEMO_DRAFT as TAQUERIA_DRAFT,
    DEMO_EXTRA_GROUPS,
    DEMO_PAYLOAD as TAQUERIA_PAYLOAD,
    demoImportResult as taqueriaImportResult,
} from '@/app/(protected)/create-menu/features/menu-import/demoMenu'

export { DEMO_MENU } from '@/app/(protected)/create-menu/features/menu-import/demoMenu'

/**
 * La taquería de ejemplo con una página más: «Combos». Solo esta vista previa la usa, para ver
 * cómo el escáner sugiere combos y qué productos del menú incluye cada uno.
 */
export const DEMO_DRAFT: ScannedMenuDraft = {
    ...TAQUERIA_DRAFT,
    categories: [
        ...TAQUERIA_DRAFT.categories,
        {
            name: 'Combos',
            existingCategoryId: null,
            products: [
                {
                    name: 'Combo Taquero',
                    description: '3 tacos de pastor + refresco o agua de jamaica',
                    price: 99,
                },
                {
                    name: 'Combo Familiar',
                    description: '6 de suadero, 2 aguas de jamaica chicas y un postre',
                    price: 249,
                },
            ],
        },
    ],
    combos: [
        {
            product: { categoryIndex: 3, productIndex: 0 },
            items: [
                {
                    name: 'tacos de pastor',
                    quantity: 3,
                    product: { categoryIndex: 0, productIndex: 0 },
                },
            ],
            // El cliente elige su bebida al pedir el combo.
            optionGroups: [
                {
                    name: 'Bebida',
                    options: [
                        { name: 'refresco', product: { categoryIndex: 1, productIndex: 3 } },
                        {
                            name: 'agua de jamaica',
                            product: { categoryIndex: 1, productIndex: 0 },
                        },
                    ],
                },
            ],
        },
        {
            product: { categoryIndex: 3, productIndex: 1 },
            items: [
                { name: 'suadero', quantity: 6, product: { categoryIndex: 0, productIndex: 1 } },
                {
                    name: 'aguas de jamaica chicas',
                    quantity: 2,
                    product: { categoryIndex: 1, productIndex: 0 },
                },
                // «Un postre» no es un producto del menú: el dueño elige cuál o lo quita.
                { name: 'postre', quantity: 1, product: null },
            ],
        },
    ],
}

/** El borrador ya revisado: el postre del Combo Familiar quedó como flan. */
export const DEMO_PAYLOAD: MenuImportPayload = {
    ...TAQUERIA_PAYLOAD,
    categories: [
        ...TAQUERIA_PAYLOAD.categories,
        {
            existingCategoryId: null,
            name: 'Combos',
            products: DEMO_DRAFT.categories[3]!.products.map((product) => ({
                name: product.name,
                description: product.description,
                price: product.price ?? 0,
            })),
        },
    ],
    combos: (DEMO_DRAFT.combos ?? []).map((combo) => ({
        product: combo.product,
        items: combo.items.map((item) => ({
            product: item.product ?? { categoryIndex: 2, productIndex: 0 },
            quantity: item.quantity,
        })),
        optionGroups: (combo.optionGroups ?? []).map((group) => ({
            name: group.name,
            products: group.options.map((option) => option.product!),
        })),
    })),
}

function productName(payload: MenuImportPayload, ref: ProductRef) {
    return payload.categories[ref.categoryIndex]?.products[ref.productIndex]?.name ?? ''
}

/** Como respondería el backend, con los combos armados. */
export function demoImportResult(payload: MenuImportPayload): MenuImportResult {
    return {
        ...taqueriaImportResult(payload),
        combos: (payload.combos ?? []).map((combo) => ({
            name: productName(payload, combo.product),
            status: 'created' as const,
            products: combo.items.map(
                (item) => `${item.quantity}× ${productName(payload, item.product)}`,
            ),
            options: (combo.optionGroups ?? []).map(
                (group) =>
                    `${group.name}: ${group.products.map((ref) => productName(payload, ref)).join(' o ')}`,
            ),
        })),
    }
}

/**
 * Datos y API simulados para la vista previa del escáner. Nada de esto sale a la red: el
 * resultado es fijo y sirve para ver cada pantalla tal como la verá el dueño.
 */

export type DemoOutcome =
    'success' | 'nothing-found' | 'failed' | 'save-failed' | 'save-item-failed'

function wait(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, ms)
        signal?.addEventListener('abort', () => {
            window.clearTimeout(timer)
            reject(new DOMException('Menu scan canceled', 'AbortError'))
        })
    })
}

export function createDemoMenuImportService(options: {
    readingMs: number
    outcome: DemoOutcome
}): MenuImportService {
    return {
        requiresBusiness: false,
        async scanMenuPhotos(_businessId, _menuId, _photos, signal) {
            await wait(options.readingMs, signal)
            if (options.outcome === 'nothing-found')
                throw new ApiError({
                    message: 'No products',
                    status: 422,
                    code: 'MENU_IMPORT_NOTHING_FOUND',
                })
            if (options.outcome === 'failed')
                throw new ApiError({
                    message: 'Extraction failed',
                    status: 502,
                    code: 'MENU_IMPORT_EXTRACTION_FAILED',
                })
            return structuredClone({ ...DEMO_DRAFT, extraGroups: DEMO_EXTRA_GROUPS })
        },
        async importMenuDraft(_businessId, _menuId, payload) {
            await wait(1_200)
            // Como respondería el backend si rechaza un producto: solo posiciones y motivo.
            if (options.outcome === 'save-item-failed')
                throw new ApiError({
                    message: 'Some categories or products are not valid',
                    status: 400,
                    code: 'MENU_IMPORT_INVALID_ITEMS',
                    details: {
                        issues: [
                            {
                                categoryIndex: 1,
                                productIndex: 2,
                                field: 'price',
                                reason: 'invalid_price',
                            },
                        ],
                    },
                })
            if (options.outcome === 'save-failed')
                throw new ApiError({ message: 'Database unavailable', status: 503 })
            return demoImportResult(payload)
        },
    }
}
