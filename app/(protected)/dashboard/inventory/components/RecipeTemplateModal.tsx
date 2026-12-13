'use client'

import { useId, useMemo, useState } from 'react'
import { Check, Search } from 'lucide-react'
import { Modal } from '@/app/components/ui/Modal'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { notify } from '@/src/lib/notifications/notify'
import { useProducts } from '@/app/(protected)/create-menu/features/product-management/useProductManagement'
import { isComboProduct } from '@/app/(protected)/create-menu/features/product-management/product.types'
import type { RecipeTemplate } from '../inventory.types'
import { useIngredients, useInventoryMutations } from '../useInventory'
import { Field, FormError, ghostButtonClass, inputClass, primaryButtonClass } from './fields'
import {
    parseRecipeLines,
    RecipeLinesEditor,
    type RecipeLine,
    type RecipeLineErrors,
} from './RecipeLinesEditor'

export const RECIPE_TEMPLATE_NAME_MAX = 60

const normalize = (value: string) =>
    value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .trim()

function apiMessage(error: unknown, fallback: string) {
    if (error instanceof ApiError) {
        if (error.status === 409) return 'Ya tienes una receta con ese nombre.'
        return error.message || fallback
    }
    return fallback
}

/**
 * Crea o edita una receta global: su nombre, sus ingredientes y los productos que la usan.
 * Los productos quedan ligados: lo que se cambie aquí cambia en todos ellos.
 */
export function RecipeTemplateModal({
    open,
    template,
    onClose,
}: {
    open: boolean
    /** null: receta nueva. */
    template: RecipeTemplate | null
    onClose: () => void
}) {
    const nameId = useId()
    const mutations = useInventoryMutations()
    const ingredients = useIngredients({ search: '', status: 'ALL' })
    const productsQuery = useProducts()
    const [name, setName] = useState(template?.name ?? '')
    const [lines, setLines] = useState<RecipeLine[]>(
        template?.lines.map((line) => ({
            ingredientId: line.ingredientId,
            quantity: String(line.quantity),
        })) ?? [],
    )
    const [productIds, setProductIds] = useState<string[]>(template?.productIds ?? [])
    const [productSearch, setProductSearch] = useState('')
    const [lineErrors, setLineErrors] = useState<RecipeLineErrors>({})
    const [nameError, setNameError] = useState('')
    const [error, setError] = useState('')
    const [confirmingDelete, setConfirmingDelete] = useState(false)

    // Los combos descuentan por los productos que incluyen; no se ligan a recetas.
    const products = useMemo(
        () => (productsQuery.data ?? []).filter((product) => !isComboProduct(product)),
        [productsQuery.data],
    )
    const term = normalize(productSearch)
    const visibleProducts = products.filter(
        (product) =>
            normalize(product.name).includes(term) ||
            normalize(product.categoryName ?? '').includes(term),
    )
    const selected = new Set(productIds)
    const saving = mutations.createTemplate.isPending || mutations.updateTemplate.isPending
    const deleting = mutations.deleteTemplate.isPending

    function toggleProduct(productId: string) {
        setError('')
        setProductIds((current) =>
            current.includes(productId)
                ? current.filter((id) => id !== productId)
                : [...current, productId],
        )
    }

    function save() {
        const trimmed = name.trim()
        if (!trimmed) {
            setNameError('Ponle un nombre a la receta.')
            return
        }
        const parsed = parseRecipeLines(lines, ingredients.data?.ingredients ?? [])
        if (!parsed.ok) {
            setLineErrors(parsed.errors)
            return
        }
        if (parsed.lines.length === 0) {
            setError('Agrega al menos un ingrediente a la receta.')
            return
        }
        const input = { name: trimmed, lines: parsed.lines, productIds }
        const onError = (failure: unknown) =>
            setError(apiMessage(failure, 'No pudimos guardar la receta. Inténtalo nuevamente.'))
        if (template)
            mutations.updateTemplate.mutate(
                { id: template.id, input },
                {
                    onSuccess: (saved) => {
                        notify.success({
                            title: 'Receta actualizada',
                            description: `Los cambios ya aplican en sus ${saved.productIds.length} productos.`,
                        })
                        onClose()
                    },
                    onError,
                },
            )
        else
            mutations.createTemplate.mutate(input, {
                onSuccess: (saved) => {
                    notify.success({
                        title: 'Receta creada',
                        description: `${saved.name} ya se puede usar en tus productos.`,
                    })
                    onClose()
                },
                onError,
            })
    }

    function remove() {
        if (!template) return
        mutations.deleteTemplate.mutate(template.id, {
            onSuccess: () => {
                notify.success({ title: 'Receta eliminada' })
                onClose()
            },
            onError: (failure) =>
                setError(
                    apiMessage(failure, 'No pudimos eliminar la receta. Inténtalo nuevamente.'),
                ),
        })
    }

    const linkedCount = template?.productIds.length ?? 0

    return (
        <Modal
            open={open}
            onClose={onClose}
            closeDisabled={saving || deleting}
            testId="recipe-template-modal"
            title={template ? 'Editar receta' : 'Nueva receta'}
            description="Ingredientes que comparten varios productos. Si la cambias, cambia en todos los productos que la usan."
            size="lg"
            footer={
                confirmingDelete ? (
                    <div
                        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
                        data-testid="recipe-template-delete-confirm"
                    >
                        <p className="text-sm font-semibold text-[#9A2A1F]">
                            {linkedCount > 0
                                ? `¿Eliminarla? ${linkedCount === 1 ? 'Su producto dejará' : `Sus ${linkedCount} productos dejarán`} de descontar estos ingredientes.`
                                : '¿Eliminar esta receta?'}
                        </p>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row">
                            <button
                                type="button"
                                onClick={() => setConfirmingDelete(false)}
                                disabled={deleting}
                                className={ghostButtonClass}
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={remove}
                                disabled={deleting}
                                data-testid="recipe-template-delete-confirm-button"
                                className="rounded-xl bg-[#B42318] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#9A2A1F] disabled:opacity-60"
                            >
                                {deleting ? 'Eliminando…' : 'Sí, eliminar'}
                            </button>
                        </div>
                    </div>
                ) : (
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
                        {template ? (
                            <button
                                type="button"
                                onClick={() => setConfirmingDelete(true)}
                                disabled={saving}
                                data-testid="recipe-template-delete"
                                className="rounded-xl px-4 py-2.5 text-sm font-bold text-[#B42318] hover:bg-[#FFF4F2] disabled:opacity-60"
                            >
                                Eliminar receta
                            </button>
                        ) : (
                            <span />
                        )}
                        <div className="flex flex-col-reverse gap-2 sm:flex-row">
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={saving}
                                className={ghostButtonClass}
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={save}
                                disabled={saving}
                                data-testid="recipe-template-save"
                                className={primaryButtonClass}
                            >
                                {saving
                                    ? 'Guardando…'
                                    : template
                                      ? 'Guardar cambios'
                                      : 'Crear receta'}
                            </button>
                        </div>
                    </div>
                )
            }
        >
            <div className="space-y-6">
                <FormError message={error} />
                <Field label="Nombre" required error={nameError}>
                    <input
                        id={nameId}
                        data-testid="recipe-template-name"
                        value={name}
                        maxLength={RECIPE_TEMPLATE_NAME_MAX}
                        placeholder="Ej. Base de gordita"
                        onChange={(event) => {
                            setName(event.target.value)
                            setNameError('')
                            setError('')
                        }}
                        onKeyDown={(event) => {
                            if (event.key === 'Enter') event.preventDefault()
                        }}
                        className={inputClass}
                    />
                </Field>

                <section aria-labelledby={`${nameId}-ingredients`} className="space-y-2">
                    <div>
                        <h3
                            id={`${nameId}-ingredients`}
                            className="text-sm font-bold text-[#243556]"
                        >
                            Ingredientes
                        </h3>
                        <p className="text-xs text-[#65738A]">
                            Cantidad que gasta cada unidad vendida de cualquiera de sus productos.
                        </p>
                    </div>
                    <RecipeLinesEditor
                        lines={lines}
                        errors={lineErrors}
                        onChange={(next) => {
                            setLineErrors({})
                            setError('')
                            setLines(next)
                        }}
                    />
                </section>

                <section aria-labelledby={`${nameId}-products`} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                        <h3 id={`${nameId}-products`} className="text-sm font-bold text-[#243556]">
                            Productos que la usan
                        </h3>
                        <span
                            className="text-xs font-semibold tabular-nums text-[#65738A]"
                            data-testid="recipe-template-selected-count"
                        >
                            {productIds.length === 1
                                ? '1 seleccionado'
                                : `${productIds.length} seleccionados`}
                        </span>
                    </div>
                    {productsQuery.isLoading ? (
                        <div
                            aria-hidden="true"
                            className="h-[42px] w-full animate-pulse rounded-xl bg-[#DCE7F4]"
                        />
                    ) : productsQuery.isError ? (
                        <p role="alert" className="text-sm text-[#B42318]">
                            No pudimos cargar tus productos.{' '}
                            <button
                                type="button"
                                className="font-bold underline"
                                onClick={() => void productsQuery.refetch()}
                            >
                                Reintentar
                            </button>
                        </p>
                    ) : products.length === 0 ? (
                        <p className="text-sm text-[#65738A]">
                            Aún no tienes productos. Puedes asignarla después.
                        </p>
                    ) : (
                        <>
                            <div className="relative">
                                <Search
                                    className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8996A9]"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    aria-label="Buscar producto"
                                    value={productSearch}
                                    onChange={(event) => setProductSearch(event.target.value)}
                                    placeholder="Buscar producto…"
                                    className={`${inputClass} pl-9`}
                                />
                            </div>
                            <ul
                                aria-label="Productos"
                                className="max-h-72 overflow-y-auto overscroll-contain rounded-xl border border-[#E8EEF6]"
                            >
                                {visibleProducts.length === 0 ? (
                                    <li className="px-3 py-3 text-sm text-[#65738A]">
                                        Sin resultados para “{productSearch.trim()}”.
                                    </li>
                                ) : (
                                    visibleProducts.map((product) => {
                                        const checked = selected.has(product.id)
                                        return (
                                            <li
                                                key={product.id}
                                                className="border-b border-[#F0F3F8] last:border-0"
                                            >
                                                <label
                                                    data-testid="recipe-template-product"
                                                    data-product={product.name}
                                                    className={`flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 transition ${checked ? 'bg-[#F4F7FF]' : 'hover:bg-[#FAFCFF]'}`}
                                                >
                                                    <input
                                                        type="checkbox"
                                                        className="peer sr-only"
                                                        checked={checked}
                                                        onChange={() => toggleProduct(product.id)}
                                                    />
                                                    <span
                                                        aria-hidden="true"
                                                        className={`grid size-5 shrink-0 place-items-center rounded-md border-2 transition peer-focus-visible:ring-4 peer-focus-visible:ring-[#2451C5]/20 ${checked ? 'border-[#2451C5] bg-[#2451C5] text-white' : 'border-[#C9D7EA] bg-white'}`}
                                                    >
                                                        {checked && (
                                                            <Check
                                                                className="size-3.5"
                                                                strokeWidth={3}
                                                            />
                                                        )}
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-semibold text-[#243556]">
                                                            {product.name}
                                                        </span>
                                                        {product.categoryName && (
                                                            <span className="block truncate text-xs text-[#8996A9]">
                                                                {product.categoryName}
                                                            </span>
                                                        )}
                                                    </span>
                                                </label>
                                            </li>
                                        )
                                    })
                                )}
                            </ul>
                        </>
                    )}
                </section>
            </div>
        </Modal>
    )
}
