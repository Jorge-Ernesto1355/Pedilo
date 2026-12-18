import { ApiError } from '@/app/auth/lib/client/api-error'
import { friendlyNotificationError } from '@/src/lib/notifications/notify'
import {
    CATEGORY_NAME_MAX_LENGTH,
    PRODUCT_DESCRIPTION_MAX_LENGTH,
    PRODUCT_NAME_MAX_LENGTH,
} from '../../description-limits'
import type { DraftErrors, EditableCategory } from './menuImportDraft'
import type { MenuImportPayload } from './menuImport.types'

/**
 * Qué falló al guardar, dicho con los nombres que el dueño ve. El backend solo manda posiciones
 * (categoría, producto, campo) y un motivo genérico; aquí se cruzan con lo que se envió.
 */
export type SaveFailure = {
    /** Mensaje general (siempre presente). */
    message: string
    /** Un renglón por cosa que falló, p. ej. «Horchata» en Bebidas: el precio no es válido. */
    lines: string[]
    /** Errores para marcar los campos en la revisión, con las mismas claves que `validateDraft`. */
    fieldErrors: DraftErrors
}

type Issue = {
    categoryIndex: number
    productIndex: number | null
    field: 'category' | 'name' | 'description' | 'price' | 'products' | 'ingredients'
    reason:
        | 'required'
        | 'too_long'
        | 'invalid_price'
        | 'invalid_quantity'
        | 'too_many'
        | 'not_found'
        | 'rejected'
}

/** Claves de la revisión para cada posición del payload (que omite lo desmarcado). */
export type PayloadKeys = Array<{ categoryKey: string; productKeys: string[] }>

export function payloadKeys(categories: EditableCategory[]): PayloadKeys {
    return categories
        .map((category) => ({
            categoryKey: category.key,
            productKeys: category.products
                .filter((product) => product.included)
                .map((product) => product.key),
        }))
        .filter((category) => category.productKeys.length > 0)
}

const MAX_LINES = 5
const GENERIC = 'No pudimos guardar los productos. Inténtalo de nuevo.'

export function describeSaveFailure(
    error: unknown,
    payload: MenuImportPayload,
    keys: PayloadKeys,
): SaveFailure {
    const recipe = failedRecipe(error, payload)
    if (recipe)
        return {
            message: 'Esto impidió guardar el menú:',
            lines: [
                `Receta «${recipe}»: no se pudo armar. Revisa sus ingredientes y cantidades, o desmárcala.`,
            ],
            fieldErrors: {},
        }
    const combo = comboProblem(error, payload)
    if (combo) return { message: 'Esto impidió guardar el menú:', lines: [combo], fieldErrors: {} }
    const extras = extrasProblem(error, payload)
    if (extras)
        return { message: 'Esto impidió guardar el menú:', lines: [extras], fieldErrors: {} }
    const issues = readIssues(error)
    if (issues.length === 0)
        return { message: friendlyNotificationError(error, GENERIC), lines: [], fieldErrors: {} }

    const lines: string[] = []
    const fieldErrors: DraftErrors = {}
    for (const issue of issues) {
        const category = payload.categories[issue.categoryIndex]
        const categoryKeys = keys[issue.categoryIndex]
        if (!category || !categoryKeys) continue
        const categoryName = category.name || 'sin nombre'

        if (issue.productIndex === null) {
            const text = categoryProblem(issue)
            lines.push(`Categoría «${categoryName}»: ${text.line}`)
            if (text.field) fieldErrors[categoryKeys.categoryKey] = text.field
            continue
        }

        const product = category.products[issue.productIndex]
        const productKey = categoryKeys.productKeys[issue.productIndex]
        if (!product || !productKey) continue
        const text = productProblem(issue)
        lines.push(`«${product.name || 'Producto sin nombre'}» en ${categoryName}: ${text.line}`)
        if (issue.field === 'name' || issue.field === 'description' || issue.field === 'price')
            fieldErrors[`${productKey}:${issue.field}`] = text.field
    }

    if (lines.length === 0)
        return { message: friendlyNotificationError(error, GENERIC), lines: [], fieldErrors: {} }
    const shown = lines.slice(0, MAX_LINES)
    if (lines.length > MAX_LINES) shown.push(`Y ${lines.length - MAX_LINES} más.`)
    return {
        message:
            lines.length === 1
                ? 'Esto impidió guardar el menú:'
                : 'Estas cosas impidieron guardar el menú:',
        lines: shown,
        fieldErrors,
    }
}

function failedRecipe(error: unknown, payload: MenuImportPayload): string | null {
    if (!(error instanceof ApiError) || error.code !== 'MENU_IMPORT_RECIPE_INVALID') return null
    const index = (error.details as { recipeIndex?: unknown } | undefined)?.recipeIndex
    if (typeof index !== 'number') return null
    return payload.recipes?.[index]?.name ?? null
}

function extrasProblem(error: unknown, payload: MenuImportPayload): string | null {
    if (!(error instanceof ApiError)) return null
    if (error.code === 'MENU_IMPORT_EXTRA_GROUPS_LIMIT')
        return 'Ya tienes el máximo de 10 grupos de opciones globales. Desmarca algún grupo de extras o archiva uno en Opciones globales.'
    if (error.code !== 'MENU_IMPORT_EXTRA_GROUP_INVALID') return null
    const index = (error.details as { extraGroupIndex?: unknown } | undefined)?.extraGroupIndex
    const name = typeof index === 'number' ? payload.extraGroups?.[index]?.name : undefined
    return `${name ? `Extras «${name}»` : 'Un grupo de extras'}: no se pudo guardar. Revisa sus precios y límites, o desmárcalo.`
}

function comboProblem(error: unknown, payload: MenuImportPayload): string | null {
    if (!(error instanceof ApiError) || error.code !== 'MENU_IMPORT_COMBO_INVALID') return null
    const index = (error.details as { comboIndex?: unknown } | undefined)?.comboIndex
    const ref = typeof index === 'number' ? payload.combos?.[index]?.product : undefined
    const name = ref
        ? payload.categories[ref.categoryIndex]?.products[ref.productIndex]?.name
        : undefined
    return `${name ? `Combo «${name}»` : 'Un combo'}: no se pudo armar. Revisa los productos que incluye (no pueden ser otros combos), o desmárcalo para guardarlo como producto normal.`
}

function readIssues(error: unknown): Issue[] {
    if (!(error instanceof ApiError)) return []
    const details = error.details as { issues?: unknown } | undefined
    if (!details || !Array.isArray(details.issues)) return []
    return details.issues.filter(
        (issue): issue is Issue =>
            typeof issue === 'object' &&
            issue !== null &&
            typeof (issue as Issue).categoryIndex === 'number' &&
            ((issue as Issue).productIndex === null ||
                typeof (issue as Issue).productIndex === 'number'),
    )
}

function categoryProblem(issue: Issue): { line: string; field?: string } {
    if (issue.reason === 'not_found')
        return {
            line: 'ya no existe en este menú. Elige otra o crea una nueva.',
            field: 'Esta categoría ya no existe en el menú. Elige otra o crea una nueva.',
        }
    if (issue.reason === 'rejected')
        return {
            line: 'no se pudo guardar. Revisa sus productos e inténtalo otra vez.',
            field: 'No se pudo guardar esta categoría. Revisa sus productos.',
        }
    if (issue.field === 'products')
        return {
            line:
                issue.reason === 'too_many'
                    ? 'tiene demasiados productos para una sola vez.'
                    : 'no tiene productos marcados.',
        }
    return issue.reason === 'too_long'
        ? {
              line: 'el nombre es demasiado largo.',
              field: `Usa ${CATEGORY_NAME_MAX_LENGTH} caracteres o menos.`,
          }
        : { line: 'le falta el nombre.', field: 'Escribe el nombre de la categoría.' }
}

function productProblem(issue: Issue): { line: string; field: string } {
    if (issue.field === 'ingredients')
        return {
            line: 'no se pudieron ligar sus ingredientes. Revisa sus cantidades.',
            field: 'Revisa las cantidades de sus ingredientes.',
        }
    if (issue.field === 'price')
        return {
            line: 'el precio no es válido.',
            field: 'Usa un precio mayor que cero con máximo 2 decimales.',
        }
    if (issue.field === 'description')
        return {
            line: 'la descripción es demasiado larga.',
            field: `Usa ${PRODUCT_DESCRIPTION_MAX_LENGTH} caracteres o menos.`,
        }
    return issue.reason === 'too_long'
        ? {
              line: 'el nombre es demasiado largo.',
              field: `Usa ${PRODUCT_NAME_MAX_LENGTH} caracteres o menos.`,
          }
        : { line: 'le falta el nombre.', field: 'Escribe el nombre.' }
}
