import { ApiError } from '@/app/auth/lib/client/api-error'
import type { MenuImportService } from '@/app/(protected)/create-menu/features/menu-import/menuImportService'
import {
    DEMO_DRAFT,
    DEMO_EXTRA_GROUPS,
    demoImportResult,
} from '@/app/(protected)/create-menu/features/menu-import/demoMenu'

export {
    DEMO_DRAFT,
    DEMO_MENU,
    DEMO_PAYLOAD,
    demoImportResult,
} from '@/app/(protected)/create-menu/features/menu-import/demoMenu'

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
