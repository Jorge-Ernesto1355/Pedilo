'use client'

import { createContext, useContext } from 'react'
import { importMenuDraft, scanMenuPhotos } from './menuImportApi'

/**
 * Funciones que usa el escáner para leer y guardar. Por defecto son las del backend; la vista
 * previa de `/debug/menu-scan-loader` pone unas simuladas para recorrer todo el flujo sin
 * llamar a la IA (y sin gastar).
 */
export type MenuImportService = {
    scanMenuPhotos: typeof scanMenuPhotos
    importMenuDraft: typeof importMenuDraft
    /** Las reales necesitan el negocio de la sesión; las simuladas no. */
    requiresBusiness: boolean
}

export const MenuImportServiceContext = createContext<MenuImportService>({
    scanMenuPhotos,
    importMenuDraft,
    requiresBusiness: true,
})

export function useMenuImportService() {
    return useContext(MenuImportServiceContext)
}
