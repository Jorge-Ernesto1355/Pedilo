'use client'

import { useState } from 'react'
import { Layers, Pencil, Plus, RefreshCw } from 'lucide-react'
import type { RecipeTemplate } from '../inventory.types'
import { useRecipeTemplates } from '../useInventory'
import { LazyRecipeTemplateModal } from './LazyInventoryModals'
import { templateSizeLabel } from './RecipeLinesEditor'

type Editor = { key: number; template: RecipeTemplate | null; open: boolean }

function productsLabel(count: number) {
    if (count === 0) return 'Sin productos'
    return count === 1 ? 'En 1 producto' : `En ${count} productos`
}

/**
 * Recetas globales del negocio: ingredientes que comparten varios productos. Se crean aquí y se
 * asignan a productos desde aquí o desde el producto (buscándolas junto a los ingredientes).
 */
export function RecipeTemplatesSection() {
    const templates = useRecipeTemplates()
    const [editor, setEditor] = useState<Editor>({ key: 0, template: null, open: false })
    const list = templates.data ?? []

    function openEditor(template: RecipeTemplate | null) {
        setEditor((current) => ({ key: current.key + 1, template, open: true }))
    }

    return (
        <section
            aria-labelledby="recipe-templates-title"
            data-testid="recipe-templates"
            className="rounded-2xl border border-[#DCE5F3] bg-white p-4 shadow-[0_8px_22px_rgb(20_48_105_/_0.055)] sm:p-6"
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="max-w-xl">
                    <h2
                        id="recipe-templates-title"
                        className="font-display text-xl tracking-[-.04em] text-[#12234A]"
                    >
                        Recetas
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-[#65738A]">
                        Arma una vez los ingredientes que se repiten y asígnala a varios productos.
                        Si la cambias, cambia en todos.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => openEditor(null)}
                    data-testid="recipe-template-new"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 py-2.5 text-sm font-bold text-[#1E40AF] transition hover:border-[#2451C5] hover:bg-[#F4F7FF]"
                >
                    <Plus className="size-4" />
                    Nueva receta
                </button>
            </div>

            {templates.isLoading ? (
                <div
                    aria-hidden="true"
                    className="mt-5 h-16 w-full animate-pulse rounded-xl bg-[#EEF3FA]"
                />
            ) : templates.isError ? (
                <p role="alert" className="mt-5 flex items-center gap-2 text-sm text-[#B42318]">
                    No pudimos cargar tus recetas.
                    <button
                        type="button"
                        onClick={() => void templates.refetch()}
                        className="inline-flex items-center gap-1 font-bold underline"
                    >
                        <RefreshCw className="size-3.5" /> Reintentar
                    </button>
                </p>
            ) : list.length === 0 ? (
                <p className="mt-5 rounded-xl bg-[#F6F9FE] px-4 py-3.5 text-sm leading-6 text-[#53647D]">
                    Por ejemplo, &ldquo;Base de gordita&rdquo; con masa y manteca para todas tus
                    gorditas. Después solo le agregas a cada una lo que la hace diferente.
                </p>
            ) : (
                <ul className="mt-5 divide-y divide-[#F0F3F8]" data-testid="recipe-template-list">
                    {list.map((template) => (
                        <li
                            key={template.id}
                            data-testid="recipe-template-row"
                            data-template={template.name}
                            className="flex items-center gap-3 py-3"
                        >
                            <span
                                aria-hidden="true"
                                className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#EEF3FF] text-[#2451C5]"
                            >
                                <Layers className="size-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold text-[#243556]">
                                    {template.name}
                                </p>
                                <p className="truncate text-xs text-[#65738A]">
                                    {templateSizeLabel(template.lines.length)} ·{' '}
                                    {productsLabel(template.productIds.length)}
                                </p>
                                <p className="mt-0.5 hidden truncate text-xs text-[#8996A9] sm:block">
                                    {template.lines.map((line) => line.ingredientName).join(', ')}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => openEditor(template)}
                                aria-label={`Editar ${template.name}`}
                                className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold text-[#1E40AF] transition hover:bg-[#F4F7FF]"
                            >
                                <Pencil className="size-4" />
                                <span className="hidden sm:inline">Editar</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <LazyRecipeTemplateModal
                key={editor.key}
                open={editor.open}
                template={editor.template}
                onClose={() => setEditor((current) => ({ ...current, open: false }))}
            />
        </section>
    )
}
