import { apiClient } from '@/src/lib/api/client'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import type { MenuImportPayload, MenuImportResult, ScannedMenuDraft } from './menuImport.types'

// Leer un menú con IA (hasta 7 páginas) puede tardar más de un minuto: el límite general de
// 15 s no alcanza. Un poco más que lo que el servidor espera al proveedor, con su reintento.
const SCAN_TIMEOUT_MS = 180_000

export async function scanMenuPhotos(
    businessId: string,
    menuId: string,
    photos: Blob[],
    signal?: AbortSignal,
): Promise<ScannedMenuDraft> {
    const form = new FormData()
    photos.forEach((photo, index) => form.append('images', photo, `menu-${index + 1}.jpg`))
    try {
        const response = await apiClient.post<{ draft: ScannedMenuDraft }>(
            `/businesses/${businessId}/menus/${menuId}/import/scan`,
            form,
            { withCredentials: true, timeout: SCAN_TIMEOUT_MS, signal },
        )
        return response.data.draft
    } catch (error) {
        // El dueño canceló la lectura: no es un error que haya que mostrar.
        if (signal?.aborted) throw new DOMException('Menu scan canceled', 'AbortError')
        throw normalizeApiError(error)
    }
}

export async function importMenuDraft(
    businessId: string,
    menuId: string,
    payload: MenuImportPayload,
): Promise<MenuImportResult> {
    try {
        const response = await apiClient.post<{ result: MenuImportResult }>(
            `/businesses/${businessId}/menus/${menuId}/import`,
            payload,
            { withCredentials: true, timeout: 60_000 },
        )
        return response.data.result
    } catch (error) {
        throw normalizeApiError(error)
    }
}
