'use client'

import { useMemo, useState } from 'react'
import { Layers, Pencil, Plus } from 'lucide-react'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { notify } from '@/src/lib/notifications/notify'
import type { RecipeTarget } from '../inventory.types'
import { formatQuantity } from '../inventoryFormat'
import { useIngredients, useInventoryMutations, useRecipe } from '../useInventory'
import { FormError, primaryButtonClass, ghostButtonClass } from './fields'
import {
    parseRecipeLines,
    RecipeLinesEditor,
    templateSizeLabel,
    type RecipeLine,
    type RecipeLineErrors,
} from './RecipeLinesEditor'

/**
 * Edits the ingredients one unit of a saved product (or option) consumes. The
 * stock is deducted from these quantities when an order is marked as ready.
 */
export function RecipeEditor({
    target,
    label,
    description = 'Cantidad que se gasta por cada unidad vendida.',
}: {
    target: RecipeTarget
    label: string
    description?: string
}) {
    const recipe = useRecipe(target)
    const ingredients = useIngredients({ search: '', status: 'ALL' })
    const mutations = useInventoryMutations()
    // Solo los productos se ligan a recetas globales.
    const usesTemplates = target.kind === 'products'
    const [draft, setDraft] = useState<RecipeLine[] | null>(null)
    const [templateDraft, setTemplateDraft] = useState<string[] | null>(null)
    const [editing, setEditing] = useState(false)
    const [error, setError] = useState('')
    const [lineErrors, setLineErrors] = useState<RecipeLineErrors>({})

    const serverLines = useMemo<RecipeLine[]>(
        () =>
            recipe.data?.lines.map((line) => ({
                ingredientId: line.ingredientId,
                quantity: String(line.quantity),
            })) ?? [],
        [recipe.data],
    )
    const lines = draft ?? serverLines
    const linked = recipe.data?.templates ?? []
    const templateIds = templateDraft ?? linked.map((template) => template.id)
    const dirty = draft !== null || templateDraft !== null

    function save() {
        const result = parseRecipeLines(lines, ingredients.data?.ingredients ?? [])
        if (!result.ok) {
            setLineErrors(result.errors)
            return
        }
        mutations.recipe.mutate(
            {
                target,
                lines: result.lines,
                ...(usesTemplates && templateDraft ? { templateIds: templateDraft } : {}),
            },
            {
                onSuccess: () => {
                    setDraft(null)
                    setTemplateDraft(null)
                    setEditing(false)
                    notify.success({
                        title: 'Receta guardada',
                        description: `Actualizamos los ingredientes de ${label}.`,
                    })
                },
                onError: (failure) =>
                    setError(
                        failure instanceof ApiError
                            ? failure.message
                            : 'No pudimos guardar la receta. Inténtalo nuevamente.',
                    ),
            },
        )
    }

    if (recipe.isLoading)
        return (
            <div
                aria-hidden="true"
                className="h-[42px] w-full animate-pulse rounded-xl bg-[#DCE7F4]"
            />
        )
    if (recipe.isError)
        return (
            <p role="alert" className="text-sm text-[#B42318]">
                No pudimos cargar la receta.{' '}
                <button
                    type="button"
                    className="font-bold underline"
                    onClick={() => void recipe.refetch()}
                >
                    Reintentar
                </button>
            </p>
        )

    function cancel() {
        setDraft(null)
        setTemplateDraft(null)
        setError('')
        setLineErrors({})
        setEditing(false)
    }

    if (!editing) {
        const byId = new Map((ingredients.data?.ingredients ?? []).map((item) => [item.id, item]))
        const ownLines = recipe.data?.lines ?? []
        const hasRecipe = ownLines.length > 0 || linked.length > 0
        return (
            <div className="space-y-2" data-testid="recipe-editor">
                {linked.length > 0 && (
                    <ul className="space-y-1.5" data-testid="recipe-linked-templates">
                        {linked.map((template) => (
                            <li
                                key={template.id}
                                className="flex items-center gap-2 text-sm font-bold text-[#12234A]"
                            >
                                <Layers aria-hidden="true" className="size-4 text-[#2451C5]" />
                                <span className="min-w-0 truncate">{template.name}</span>
                                <span className="shrink-0 text-xs font-semibold text-[#65738A]">
                                    {templateSizeLabel(template.lines.length)}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                {ownLines.length > 0 ? (
                    <ul className="divide-y divide-[#F0F3F8]" data-testid="recipe-summary">
                        {ownLines.map((line) => {
                            const ingredient = byId.get(line.ingredientId)
                            return (
                                <li
                                    key={line.ingredientId}
                                    className="py-1.5 text-sm font-semibold text-[#243556]"
                                >
                                    {ingredient
                                        ? `${formatQuantity(line.quantity, ingredient.unit)} ${ingredient.name}`
                                        : 'Ingrediente'}
                                </li>
                            )
                        })}
                    </ul>
                ) : linked.length > 0 ? null : (
                    <p className="text-sm text-[#8996A9]">
                        Sin receta: este elemento no descuenta inventario.
                    </p>
                )}
                <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#C9D7EA] bg-white py-1.5 pl-1.5 pr-3.5 text-sm font-bold text-[#1E40AF] transition hover:border-[#2451C5] hover:bg-[#F4F7FF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                >
                    <span
                        aria-hidden="true"
                        className="grid size-7 place-items-center rounded-lg bg-[#EEF3FF] text-[#2451C5]"
                    >
                        {hasRecipe ? <Pencil className="size-3.5" /> : <Plus className="size-4" />}
                    </span>
                    {hasRecipe ? 'Editar' : 'Agregar ingredientes'}
                </button>
            </div>
        )
    }

    return (
        <div className="space-y-3" data-testid="recipe-editor">
            <p className="text-xs text-[#65738A]">{description}</p>
            <FormError message={error} />
            <RecipeLinesEditor
                revealOnMount
                lines={lines}
                errors={lineErrors}
                onChange={(next) => {
                    setError('')
                    setLineErrors({})
                    setDraft(next)
                }}
                templates={
                    usesTemplates
                        ? {
                              selectedIds: templateIds,
                              onChange: (next) => {
                                  setError('')
                                  setTemplateDraft(next)
                              },
                          }
                        : undefined
                }
            />
            <div className="flex justify-end gap-2">
                <button
                    type="button"
                    onClick={cancel}
                    disabled={mutations.recipe.isPending}
                    className={ghostButtonClass}
                >
                    Cancelar
                </button>
                <button
                    type="button"
                    onClick={save}
                    disabled={!dirty || mutations.recipe.isPending}
                    className={primaryButtonClass}
                >
                    {mutations.recipe.isPending ? 'Guardando…' : 'Guardar receta'}
                </button>
            </div>
        </div>
    )
}
