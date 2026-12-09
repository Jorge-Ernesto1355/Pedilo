'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { Layers, Search, Trash2, X } from 'lucide-react'
import type { Ingredient, RecipeTemplate } from '../inventory.types'
import { maxQuantity, maxQuantityLabel, unitLabels, unitNames } from '../inventoryFormat'
import { useIngredients, useRecipeTemplates } from '../useInventory'
import { inputClass, parseDecimal, quantityOnly } from './fields'

export type RecipeLine = { ingredientId: string; quantity: string }
export type RecipeLineErrors = Record<string, string>

const MAX_LINES = 50
// Rows the ingredient picker shows before it scrolls: 8 rows of 36px plus 4px of padding.
const VISIBLE_RESULTS = 8
const RESULT_ROW_PX = 36

/** Validates every row; returns API-ready lines, or an error per ingredient id. */
export function parseRecipeLines(
    lines: RecipeLine[],
    ingredients: Ingredient[],
):
    | { ok: true; lines: { ingredientId: string; quantity: number }[] }
    | { ok: false; errors: RecipeLineErrors } {
    const byId = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]))
    const errors: RecipeLineErrors = {}
    const parsed: { ingredientId: string; quantity: number }[] = []
    for (const line of lines) {
        const quantity = parseDecimal(line.quantity)
        const ingredient = byId.get(line.ingredientId)
        if (quantity === null || quantity <= 0)
            errors[line.ingredientId] = 'Escribe una cantidad mayor a cero.'
        else if (ingredient && quantity > maxQuantity[ingredient.unit])
            errors[line.ingredientId] = `El máximo es ${maxQuantityLabel[ingredient.unit]}.`
        else parsed.push({ ingredientId: line.ingredientId, quantity })
    }
    return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, lines: parsed }
}

/** "Tiene 1 ingrediente" / "Tiene 7 ingredientes". */
export function templateSizeLabel(count: number) {
    return `Tiene ${count} ${count === 1 ? 'ingrediente' : 'ingredientes'}`
}

type PickerResult =
    | { kind: 'template'; id: string; template: RecipeTemplate }
    | { kind: 'ingredient'; id: string; ingredient: Ingredient }

const normalize = (value: string) =>
    value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .trim()

/**
 * Controlled list of recipe rows with a searchable ingredient picker. It never
 * talks to the recipe API, so it works both for new products (draft) and saved ones.
 * With `templates` (products only), the search also finds global recipes: picking one
 * links it, and all its ingredients come along.
 */
export function RecipeLinesEditor({
    lines,
    onChange,
    errors = {},
    revealOnMount = false,
    templates,
}: {
    lines: RecipeLine[]
    onChange: (next: RecipeLine[]) => void
    errors?: RecipeLineErrors
    /** Scroll the search box fully into view once it appears (opened from a button). */
    revealOnMount?: boolean
    templates?: { selectedIds: string[]; onChange: (next: string[]) => void }
}) {
    const templatesQuery = useRecipeTemplates(Boolean(templates))
    const allTemplates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data])
    const selectedTemplateIds = templates?.selectedIds ?? []
    const ingredientsQuery = useIngredients({ search: '', status: 'ALL' })
    const ingredients = useMemo(
        () => ingredientsQuery.data?.ingredients ?? [],
        [ingredientsQuery.data],
    )
    const byId = useMemo(
        () => new Map(ingredients.map((ingredient) => [ingredient.id, ingredient])),
        [ingredients],
    )
    const id = useId()
    const listboxId = `${id}-options`
    const [query, setQuery] = useState('')
    const [open, setOpen] = useState(false)
    const [active, setActive] = useState(0)
    // Renglón recién agregado: su cantidad recibe el foco al aparecer.
    const [justAdded, setJustAdded] = useState<string | null>(null)
    const pickerRef = useRef<HTMLDivElement>(null)

    const used = new Set(lines.map((line) => line.ingredientId))
    const term = normalize(query)
    const results: PickerResult[] = [
        // Recetas primero: con una sola elección llegan varios ingredientes.
        ...(templates
            ? allTemplates
                  .filter(
                      (template) =>
                          !selectedTemplateIds.includes(template.id) &&
                          normalize(template.name).includes(term),
                  )
                  .map((template) => ({
                      kind: 'template' as const,
                      id: `template-${template.id}`,
                      template,
                  }))
            : []),
        ...ingredients
            .filter(
                (ingredient) =>
                    !used.has(ingredient.id) && normalize(ingredient.name).includes(term),
            )
            .map((ingredient) => ({
                kind: 'ingredient' as const,
                id: ingredient.id,
                ingredient,
            })),
    ]
    const atLimit = lines.length >= MAX_LINES

    // Keep the search box and every result in view: when the picker opens, when the results
    // change while typing, and when the visible area shrinks (the phone keyboard opening).
    // 'nearest' scrolls only as much as needed; if the picker is taller than the screen it
    // aligns its top, so the search box never scrolls away.
    const resultCount = results.length

    // Opened on purpose ("Agregar ingredientes"): show the whole search box, not half of it.
    // Waits for the ingredients to load, since the box only exists after that.
    const revealed = useRef(false)
    const pickerReady = !ingredientsQuery.isLoading && !ingredientsQuery.isError
    useEffect(() => {
        if (!revealOnMount || revealed.current || !pickerReady) return
        revealed.current = true
        const frame = window.requestAnimationFrame(() =>
            pickerRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
        )
        return () => window.cancelAnimationFrame(frame)
    }, [revealOnMount, pickerReady])
    useEffect(() => {
        if (!open) return
        const reveal = () =>
            pickerRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        const frame = window.requestAnimationFrame(reveal)
        const viewport = window.visualViewport
        viewport?.addEventListener('resize', reveal)
        return () => {
            window.cancelAnimationFrame(frame)
            viewport?.removeEventListener('resize', reveal)
        }
    }, [open, resultCount])

    // Keep the highlighted option visible while moving with the arrow keys.
    useEffect(() => {
        if (!open || !results[active]) return
        document
            .getElementById(`${id}-option-${results[active].id}`)
            ?.scrollIntoView({ block: 'nearest' })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, open])

    function addIngredient(ingredient: Ingredient) {
        onChange([...lines, { ingredientId: ingredient.id, quantity: '' }])
        setQuery('')
        setOpen(false)
        setActive(0)
        setJustAdded(ingredient.id)
    }

    // Una receta global no tiene cantidades que escribir: queda ligada tal cual.
    function linkTemplate(template: RecipeTemplate) {
        templates?.onChange([...selectedTemplateIds, template.id])
        setQuery('')
        setOpen(false)
        setActive(0)
    }

    function add(result: PickerResult) {
        if (result.kind === 'template') linkTemplate(result.template)
        else addIngredient(result.ingredient)
    }

    const linkedTemplates = selectedTemplateIds.map(
        (templateId) =>
            allTemplates.find((template) => template.id === templateId) ?? {
                id: templateId,
                name: 'Receta',
                lines: [],
            },
    )

    if (ingredientsQuery.isLoading)
        return (
            <div
                aria-hidden="true"
                className="h-[42px] w-full animate-pulse rounded-xl bg-[#DCE7F4]"
            />
        )
    if (ingredientsQuery.isError)
        return (
            <p role="alert" className="text-sm text-[#B42318]">
                No pudimos cargar tus ingredientes.{' '}
                <button
                    type="button"
                    className="font-bold underline"
                    onClick={() => void ingredientsQuery.refetch()}
                >
                    Reintentar
                </button>
            </p>
        )
    if (ingredients.length === 0)
        return (
            <p className="text-sm leading-6 text-[#65738A]">
                Aún no tienes ingredientes.{' '}
                <Link
                    href="/dashboard/inventory"
                    className="font-semibold text-[#2451C5] underline underline-offset-2"
                >
                    Créalos en Inventario
                </Link>{' '}
                para armar esta receta.
            </p>
        )

    return (
        <div className="space-y-3" data-testid="recipe-lines">
            {linkedTemplates.length > 0 && (
                <ul className="space-y-2" aria-label="Recetas globales">
                    {linkedTemplates.map((template) => (
                        <li
                            key={template.id}
                            data-testid="recipe-template-chip"
                            className="flex items-start gap-3 rounded-xl border border-[#D6E2F5] bg-[#F6F9FE] px-3 py-2.5"
                        >
                            <span
                                aria-hidden="true"
                                className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-white text-[#2451C5]"
                            >
                                <Layers className="size-4" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-[#12234A]">
                                    {template.name}
                                </p>
                                <p className="truncate text-xs text-[#65738A]">
                                    {templateSizeLabel(template.lines.length)}
                                    {template.lines.length > 0 &&
                                        ` · ${template.lines.map((line) => line.ingredientName).join(', ')}`}
                                </p>
                            </div>
                            <button
                                type="button"
                                aria-label={`Quitar la receta ${template.name}`}
                                onClick={() =>
                                    templates?.onChange(
                                        selectedTemplateIds.filter((id) => id !== template.id),
                                    )
                                }
                                className="grid size-8 shrink-0 place-items-center rounded-lg text-[#65738A] hover:bg-white hover:text-[#B42318]"
                            >
                                <X className="size-4" />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {lines.length === 0 ? (
                linkedTemplates.length > 0 ? null : (
                    <p className="text-sm text-[#8996A9]">
                        Sin receta: este elemento no descuenta inventario.
                    </p>
                )
            ) : (
                <ul className="divide-y divide-[#F0F3F8]">
                    {lines.map((line) => {
                        const ingredient = byId.get(line.ingredientId)
                        const error = errors[line.ingredientId]
                        return (
                            <li
                                key={line.ingredientId}
                                className="py-2.5"
                                data-testid="recipe-line"
                            >
                                <div className="flex items-center gap-2">
                                    <p className="min-w-0 flex-1 truncate text-sm font-semibold text-[#243556]">
                                        {ingredient?.name ?? 'Ingrediente'}
                                    </p>
                                    <div className="relative w-32 shrink-0">
                                        <input
                                            id={`${id}-qty-${line.ingredientId}`}
                                            // Recién elegido: listo para escribir la cantidad.
                                            autoFocus={line.ingredientId === justAdded}
                                            aria-label={`Cantidad de ${ingredient?.name ?? 'ingrediente'}`}
                                            aria-invalid={Boolean(error)}
                                            value={line.quantity}
                                            inputMode="decimal"
                                            placeholder="0"
                                            onKeyDown={(event) => {
                                                // Never submit a surrounding product form from here.
                                                if (event.key === 'Enter') event.preventDefault()
                                            }}
                                            onChange={(event) =>
                                                onChange(
                                                    lines.map((item) =>
                                                        item.ingredientId === line.ingredientId
                                                            ? {
                                                                  ...item,
                                                                  quantity: quantityOnly(
                                                                      event.target.value,
                                                                  ),
                                                              }
                                                            : item,
                                                    ),
                                                )
                                            }
                                            className={`${inputClass} pr-10 ${error ? 'border-[#B42318]' : ''}`}
                                        />
                                        <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-xs text-[#8996A9]">
                                            {ingredient ? unitLabels[ingredient.unit] : ''}
                                        </span>
                                    </div>
                                    <button
                                        data-tooltip="Quita este insumo de la receta"
                                        type="button"
                                        aria-label={`Quitar ${ingredient?.name ?? 'ingrediente'}`}
                                        onClick={() =>
                                            onChange(
                                                lines.filter(
                                                    (item) =>
                                                        item.ingredientId !== line.ingredientId,
                                                ),
                                            )
                                        }
                                        className="grid size-9 shrink-0 place-items-center rounded-lg text-[#B42318] hover:bg-[#FFF4F2]"
                                    >
                                        <Trash2 className="size-4" />
                                    </button>
                                </div>
                                {error && (
                                    <p
                                        role="alert"
                                        className="mt-1 text-xs font-medium text-[#B42318]"
                                    >
                                        {error}
                                    </p>
                                )}
                            </li>
                        )
                    })}
                </ul>
            )}

            <div
                ref={pickerRef}
                onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
                }}
            >
                <div className="relative">
                    <Search
                        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#8996A9]"
                        aria-hidden="true"
                    />
                    <input
                        role="combobox"
                        aria-expanded={open}
                        aria-controls={listboxId}
                        aria-autocomplete="list"
                        aria-activedescendant={
                            open && results[active]
                                ? `${id}-option-${results[active].id}`
                                : undefined
                        }
                        aria-label={
                            templates ? 'Buscar ingrediente o receta' : 'Buscar ingrediente'
                        }
                        value={query}
                        disabled={atLimit}
                        placeholder={
                            atLimit
                                ? 'Llegaste al máximo de ingredientes'
                                : templates
                                  ? 'Buscar ingrediente o receta para agregar…'
                                  : 'Buscar ingrediente para agregar…'
                        }
                        onFocus={() => setOpen(true)}
                        onChange={(event) => {
                            setQuery(event.target.value)
                            setActive(0)
                            setOpen(true)
                        }}
                        onKeyDown={(event) => {
                            if (event.key === 'ArrowDown') {
                                event.preventDefault()
                                setOpen(true)
                                setActive((current) => Math.min(current + 1, results.length - 1))
                            } else if (event.key === 'ArrowUp') {
                                event.preventDefault()
                                setActive((current) => Math.max(current - 1, 0))
                            } else if (event.key === 'Enter') {
                                event.preventDefault()
                                if (open && results[active]) add(results[active])
                            } else if (event.key === 'Escape' && open) {
                                event.stopPropagation()
                                setOpen(false)
                            }
                        }}
                        className={`${inputClass} pl-9`}
                    />
                </div>
                {open && !atLimit && (
                    <ul
                        id={listboxId}
                        role="listbox"
                        aria-label={
                            templates
                                ? 'Ingredientes y recetas disponibles'
                                : 'Ingredientes disponibles'
                        }
                        style={{ maxHeight: VISIBLE_RESULTS * RESULT_ROW_PX + 8 }}
                        className="mt-1.5 overflow-y-auto overscroll-contain rounded-xl bg-[#F6F9FE] p-1"
                    >
                        {results.length === 0 ? (
                            <li className="px-3 py-2.5 text-sm text-[#65738A]">
                                {query.trim()
                                    ? `Sin resultados para “${query.trim()}”.`
                                    : templates
                                      ? 'Ya agregaste todos tus ingredientes y recetas.'
                                      : 'Ya agregaste todos tus ingredientes.'}
                            </li>
                        ) : (
                            results.map((result, index) => (
                                <li
                                    key={result.id}
                                    id={`${id}-option-${result.id}`}
                                    role="option"
                                    aria-selected={index === active}
                                    data-testid={
                                        result.kind === 'template'
                                            ? 'recipe-template-option'
                                            : undefined
                                    }
                                    onMouseDown={(event) => event.preventDefault()}
                                    onMouseEnter={() => setActive(index)}
                                    onClick={() =>
                                        result.kind === 'template'
                                            ? linkTemplate(result.template)
                                            : addIngredient(result.ingredient)
                                    }
                                    className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm transition ${index === active ? 'bg-white text-[#12234A] shadow-sm' : 'text-[#243556]'}`}
                                >
                                    {result.kind === 'template' ? (
                                        <>
                                            <span className="flex min-w-0 items-center gap-2 font-semibold">
                                                <Layers
                                                    aria-hidden="true"
                                                    className="size-4 shrink-0 text-[#2451C5]"
                                                />
                                                <span className="truncate">
                                                    {result.template.name}
                                                </span>
                                            </span>
                                            <span className="shrink-0 rounded-md bg-[#EAF0FF] px-2 py-0.5 text-xs font-bold text-[#1E40AF]">
                                                {templateSizeLabel(result.template.lines.length)}
                                            </span>
                                        </>
                                    ) : (
                                        <>
                                            <span className="min-w-0 truncate font-semibold">
                                                {result.ingredient.name}
                                            </span>
                                            <span className="shrink-0 text-xs text-[#8996A9]">
                                                {unitNames[result.ingredient.unit]}
                                            </span>
                                        </>
                                    )}
                                </li>
                            ))
                        )}
                    </ul>
                )}
            </div>
        </div>
    )
}
