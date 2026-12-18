'use client'

import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AlertTriangle, LoaderCircle } from 'lucide-react'
import type { MenuImportPayload, MenuImportResult } from './menuImport.types'

type CategoryPlan = {
    /** Pasos finales: ingredientes y recetas base (Inventario) y extras (opciones globales). */
    kind?: 'category' | 'ingredients' | 'recipes' | 'extras' | 'combos'
    name: string
    status: 'created' | 'existing'
    products: Array<{ name: string; skipped: boolean }>
}

type MenuSaveTimelineProps = {
    menuName: string
    payload: MenuImportPayload
    /** `null` mientras el servidor guarda. */
    result: MenuImportResult | null
    /** Si falló: mensaje general y, cuando se sabe, qué producto o categoría lo causó. */
    failure: { message: string; lines: string[] } | null
    /** Salta al resumen final sin esperar la animación. */
    skip: boolean
    onFinished: () => void
    /** Multiplica la velocidad de la reproducción (la demostración del home va más rápido). */
    speed?: number
}

const SPRING = { type: 'spring', stiffness: 420, damping: 34 } as const
const VISIBLE_PRODUCTS = 6

/** Lo que pasó en cada categoría. Si el backend no manda el detalle, se arma con lo enviado. */
function buildPlan(payload: MenuImportPayload, result: MenuImportResult): CategoryPlan[] {
    return [
        ...categoryPlan(payload, result),
        ...ingredientsPlan(payload, result),
        ...recipesPlan(payload, result),
        ...extrasPlan(payload, result),
        ...combosPlan(payload, result),
    ]
}

/** Combos: los que ya existían con ese nombre no se cambiaron. */
function combosPlan(payload: MenuImportPayload, result: MenuImportResult | null) {
    const products = result?.combos
        ? result.combos.map((combo) => ({
              name: `${combo.name}: ${[...combo.products, ...(combo.options ?? [])].join(', ')}`,
              skipped: combo.status === 'existing',
          }))
        : (payload.combos ?? []).map((combo) => {
              const name = (ref: { categoryIndex: number; productIndex: number }) =>
                  payload.categories[ref.categoryIndex]?.products[ref.productIndex]?.name ?? ''
              const items = combo.items.map((item) =>
                  item.quantity > 1
                      ? `${item.quantity}× ${name(item.product)}`
                      : name(item.product),
              )
              const options = (combo.optionGroups ?? []).map(
                  (group) => `${group.name}: ${group.products.map(name).join(' o ')}`,
              )
              return {
                  name: `${name(combo.product)}: ${[...items, ...options].join(', ')}`,
                  skipped: false,
              }
          })
    if (products.length === 0) return []
    return [{ kind: 'combos' as const, name: 'Combos', status: 'created' as const, products }]
}

/** Grupos de extras: los que ya existían solo se completaron con los extras que les faltaban. */
function extrasPlan(payload: MenuImportPayload, result: MenuImportResult | null) {
    const groups = result?.extraGroups
        ? result.extraGroups.map((group) => ({
              name: group.name,
              options: group.options,
              existing: group.status === 'existing',
          }))
        : (payload.extraGroups ?? []).map((group) => ({
              name: group.name,
              options: group.options.map((option) => option.name),
              existing: group.existingGroupId !== null,
          }))
    const products = groups.map((group) => ({
        name: group.options.length > 0 ? `${group.name}: ${group.options.join(', ')}` : group.name,
        skipped: group.existing,
    }))
    if (products.length === 0) return []
    return [{ kind: 'extras' as const, name: 'Extras', status: 'created' as const, products }]
}

/**
 * Recetas base (las que ya existían solo se asignaron) y después la receta propia de cada
 * producto con ingredientes que no le llegan por una receta base.
 */
function recipesPlan(payload: MenuImportPayload, result: MenuImportResult | null) {
    const shared = result?.recipes
        ? result.recipes.map((recipe) => ({
              name: recipe.name,
              skipped: recipe.status === 'existing',
          }))
        : (payload.recipes ?? []).map((recipe) => ({
              name: recipe.name,
              skipped: recipe.existingTemplateId !== null,
          }))
    const own = result?.productRecipes
        ? result.productRecipes.map((item) => ({
              name: `${item.product}: ${item.ingredients.join(', ')}`,
              skipped: false,
          }))
        : payload.categories.flatMap((category) =>
              category.products
                  .filter((product) => (product.ingredients ?? []).length > 0)
                  .map((product) => ({
                      name: `${product.name}: ${(product.ingredients ?? []).map((line) => line.ingredient).join(', ')}`,
                      skipped: false,
                  })),
          )
    const products = [...shared, ...own]
    if (products.length === 0) return []
    return [{ kind: 'recipes' as const, name: 'Recetas', status: 'created' as const, products }]
}

const INGREDIENTS_STEP = 'Ingredientes'

function ingredientsPlan(payload: MenuImportPayload, result: MenuImportResult | null) {
    const outcome = result?.ingredients
    const products = outcome
        ? [
              ...outcome.created.map((name) => ({ name, skipped: false })),
              ...outcome.existing.map((name) => ({ name, skipped: true })),
          ]
        : (payload.ingredients ?? []).map((ingredient) => ({
              name: ingredient.name,
              skipped: false,
          }))
    if (products.length === 0) return []
    return [
        {
            kind: 'ingredients' as const,
            name: INGREDIENTS_STEP,
            status: 'created' as const,
            products,
        },
    ]
}

function categoryPlan(payload: MenuImportPayload, result: MenuImportResult): CategoryPlan[] {
    if (result.categories?.length) {
        return result.categories.map((category) => ({
            name: category.name,
            status: category.status,
            products: [
                ...category.createdProducts.map((name) => ({ name, skipped: false })),
                ...category.skippedProducts.map((name) => ({ name, skipped: true })),
            ],
        }))
    }
    return payload.categories.map((category) => ({
        name: category.name,
        status: category.existingCategoryId ? 'existing' : 'created',
        products: category.products.map((product) => ({ name: product.name, skipped: false })),
    }))
}

type Beat = { category: number; product: number; delay: number }

/**
 * Pasos de la reproducción: abrir una categoría, cada producto, cerrarla. El ritmo se ajusta al
 * tamaño del menú para que uno de 10 productos se lea con calma y uno de 300 no tarde un minuto.
 */
function buildBeats(plan: CategoryPlan[], speed: number): Beat[] {
    const total = plan.reduce((sum, category) => sum + category.products.length, 0)
    const productDelay = Math.round(Math.min(260, Math.max(55, 5_000 / Math.max(1, total))))
    const categoryDelay = plan.length > 8 ? 260 : 520
    const beats: Beat[] = []
    plan.forEach((category, index) => {
        beats.push({ category: index, product: 0, delay: categoryDelay })
        category.products.forEach((_, product) =>
            beats.push({ category: index, product: product + 1, delay: productDelay }),
        )
        beats.push({ category: index + 1, product: -1, delay: categoryDelay * 0.7 })
    })
    return beats.map((beat) => ({ ...beat, delay: beat.delay / speed }))
}

/**
 * Guardado del menú contado paso a paso: cada categoría se crea (o se reutiliza), sus productos
 * entran uno por uno con su contador, y al terminar pasa a la siguiente. La transacción del
 * servidor ya terminó cuando empieza la reproducción: lo que se ve es lo que de verdad se guardó.
 */
export function MenuSaveTimeline({
    menuName,
    payload,
    result,
    failure,
    skip,
    speed = 1,
    onFinished,
}: MenuSaveTimelineProps) {
    const reducedMotion = Boolean(useReducedMotion())
    const plan = useMemo(() => (result ? buildPlan(payload, result) : null), [payload, result])
    const beats = useMemo(() => (plan ? buildBeats(plan, speed) : []), [plan, speed])
    const [beat, setBeat] = useState(0)
    const finished = plan !== null && (skip || reducedMotion || beat >= beats.length)

    useEffect(() => {
        if (!plan || finished) return
        const timer = window.setTimeout(() => setBeat((current) => current + 1), beats[beat]!.delay)
        return () => window.clearTimeout(timer)
    }, [plan, beats, beat, finished])

    useEffect(() => {
        if (finished) onFinished()
    }, [finished, onFinished])

    // Posición actual: categoría activa y cuántos de sus productos ya se mostraron.
    const position = finished
        ? { category: plan!.length, product: 0 }
        : beat === 0
          ? { category: 0, product: -1 }
          : beats[beat - 1]!
    const activeCategory = position.category
    const shownInActive = Math.max(0, position.product)

    const rows = plan ?? pendingPlan(payload)
    // El contador del encabezado es de productos: el paso de ingredientes no suma.
    const totalProducts = rows.reduce(
        (sum, category) =>
            category.kind && category.kind !== 'category'
                ? sum
                : sum + category.products.filter((product) => !product.skipped).length,
        0,
    )
    const savedSoFar = rows.reduce((sum, category, index) => {
        const created = category.products.filter((product) => !product.skipped)
        if (!plan || index > activeCategory || (category.kind && category.kind !== 'category'))
            return sum
        if (index < activeCategory) return sum + created.length
        return (
            sum +
            category.products.slice(0, shownInActive).filter((product) => !product.skipped).length
        )
    }, 0)
    const progress = totalProducts === 0 ? (finished ? 1 : 0) : savedSoFar / totalProducts

    if (failure) return <SaveFailed message={failure.message} lines={failure.lines} />

    return (
        <div className="space-y-5">
            <Header
                finished={finished}
                waiting={!plan}
                menuName={menuName}
                saved={finished ? (result?.createdProducts ?? savedSoFar) : savedSoFar}
                total={totalProducts}
                progress={progress}
                reducedMotion={reducedMotion}
                activeName={rows[activeCategory]?.name}
                activeKind={rows[activeCategory]?.kind}
                activeStatus={rows[activeCategory]?.status}
                activeHasProducts={shownInActive > 0}
                skipped={result?.skippedProducts ?? 0}
            />

            <ol className="relative" aria-label="Categorías guardadas">
                {rows.map((category, index) => {
                    const state =
                        !plan && index === 0
                            ? 'waiting'
                            : index < activeCategory
                              ? 'done'
                              : index === activeCategory && plan
                                ? 'active'
                                : 'queued'
                    return (
                        <TimelineRow
                            key={`${category.name}-${index}`}
                            category={category}
                            state={state}
                            isLast={index === rows.length - 1}
                            shown={state === 'active' ? shownInActive : 0}
                            reducedMotion={reducedMotion}
                        />
                    )
                })}
            </ol>
        </div>
    )
}

/** Mientras el servidor responde todavía no se sabe qué categorías existían. */
function pendingPlan(payload: MenuImportPayload): CategoryPlan[] {
    return [
        ...payload.categories.map((category) => ({
            name: category.name,
            status: category.existingCategoryId ? ('existing' as const) : ('created' as const),
            products: category.products.map((product) => ({
                name: product.name,
                skipped: false,
            })),
        })),
        ...ingredientsPlan(payload, null),
        ...recipesPlan(payload, null),
        ...extrasPlan(payload, null),
        ...combosPlan(payload, null),
    ]
}

function Header({
    finished,
    waiting,
    menuName,
    saved,
    total,
    progress,
    reducedMotion,
    activeName,
    activeKind,
    activeStatus,
    activeHasProducts,
    skipped,
}: {
    finished: boolean
    waiting: boolean
    menuName: string
    saved: number
    total: number
    progress: number
    reducedMotion: boolean
    activeName?: string
    activeKind?: CategoryPlan['kind']
    activeStatus?: 'created' | 'existing'
    activeHasProducts: boolean
    skipped: number
}) {
    const label = waiting
        ? `Guardando en «${menuName}»…`
        : finished
          ? `Ya están en «${menuName}»`
          : activeKind === 'ingredients'
            ? 'Agregando ingredientes a Inventario'
            : activeKind === 'recipes'
              ? 'Armando las recetas base'
              : activeKind === 'extras'
                ? 'Guardando los extras en opciones globales'
                : activeKind === 'combos'
                  ? 'Armando los combos'
                  : activeStatus === 'created' && !activeHasProducts
                    ? `Creando la categoría «${activeName}»`
                    : `Agregando productos a «${activeName}»`

    return (
        <div
            className={`rounded-2xl border p-4 transition-colors duration-500 sm:p-5 ${finished ? 'border-[#BFE3CD] bg-[#F3FAF6]' : 'border-[#DCE5F3] bg-[#FBFCFE]'}`}
        >
            <div className="flex items-start gap-3.5">
                <StatusBadge finished={finished} reducedMotion={reducedMotion} />
                <div className="min-w-0 flex-1">
                    <p className="text-sm text-[#4D5D78]" aria-live="polite">
                        <span className="font-display text-3xl tabular-nums tracking-[-.04em] text-[#10224A]">
                            {saved}
                        </span>
                        <span className="font-semibold text-[#8996A9]"> de {total}</span>{' '}
                        {total === 1 ? 'producto creado' : 'productos creados'}
                    </p>
                    <AnimatePresence mode="wait" initial={false}>
                        <motion.p
                            key={label}
                            initial={reducedMotion ? false : { opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.18 }}
                            className={`mt-0.5 truncate text-xs font-semibold ${finished ? 'text-[#23814C]' : 'text-[#2451C5]'}`}
                        >
                            {label}
                        </motion.p>
                    </AnimatePresence>
                </div>
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#E8EEF6]">
                <motion.div
                    className={`h-full origin-left rounded-full ${finished ? 'bg-[#23814C]' : 'bg-[#2451C5]'}`}
                    initial={false}
                    animate={{ scaleX: progress }}
                    transition={
                        reducedMotion
                            ? { duration: 0 }
                            : { type: 'spring', stiffness: 140, damping: 24 }
                    }
                />
            </div>
            {finished && skipped > 0 && (
                <p className="mt-3 text-xs leading-5 text-[#4D5D78]">
                    {skipped === 1
                        ? '1 producto ya existía en su categoría y no se duplicó.'
                        : `${skipped} productos ya existían en su categoría y no se duplicaron.`}
                </p>
            )}
        </div>
    )
}

function StatusBadge({ finished, reducedMotion }: { finished: boolean; reducedMotion: boolean }) {
    return (
        <span className="relative grid size-11 shrink-0 place-items-center" aria-hidden="true">
            <AnimatePresence initial={false} mode="popLayout">
                {finished ? (
                    <motion.span
                        key="done"
                        initial={reducedMotion ? false : { scale: 0.4, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                        className="grid size-11 place-items-center rounded-full bg-[#23814C] shadow-[0_10px_22px_-12px_rgba(35,129,76,.9)]"
                    >
                        <DrawnCheck className="size-5" reducedMotion={reducedMotion} />
                    </motion.span>
                ) : (
                    <motion.span
                        key="working"
                        exit={{ scale: 0.6, opacity: 0 }}
                        className="grid size-11 place-items-center rounded-full bg-[#EAF0FF] text-[#2451C5]"
                    >
                        <LoaderCircle
                            className={`size-5 ${reducedMotion ? '' : 'animate-spin'}`}
                            strokeWidth={2.5}
                        />
                    </motion.span>
                )}
            </AnimatePresence>
        </span>
    )
}

function DrawnCheck({ className, reducedMotion }: { className: string; reducedMotion: boolean }) {
    return (
        <svg viewBox="0 0 24 24" className={className} fill="none">
            <motion.path
                d="M5 12.5l4.5 4.5L19 7.5"
                stroke="white"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reducedMotion ? false : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.32, delay: 0.08, ease: [0.65, 0, 0.35, 1] }}
            />
        </svg>
    )
}

type RowState = 'waiting' | 'queued' | 'active' | 'done'

function TimelineRow({
    category,
    state,
    isLast,
    shown,
    reducedMotion,
}: {
    category: CategoryPlan
    state: RowState
    isLast: boolean
    shown: number
    reducedMotion: boolean
}) {
    const created = category.products.filter((product) => !product.skipped).length
    const skipped = category.products.length - created
    const createdShown = category.products
        .slice(0, shown)
        .filter((product) => !product.skipped).length
    const visible = category.products.slice(Math.max(0, shown - VISIBLE_PRODUCTS), shown)
    const hiddenBefore = Math.max(0, shown - VISIBLE_PRODUCTS)
    const ingredients = category.kind === 'ingredients'
    const recipes = category.kind === 'recipes'
    const extras = category.kind === 'extras'
    const combos = category.kind === 'combos'
    const inventory = ingredients || recipes
    const noun = (count: number) =>
        `${recipes ? 'receta' : ingredients ? 'ingrediente' : extras ? 'grupo' : combos ? 'combo' : 'producto'}${count === 1 ? '' : 's'}`
    const createdWord = (count: number) =>
        `${noun(count)} ${recipes ? 'creada' : 'creado'}${count === 1 ? '' : 's'}`

    const detail =
        state === 'done'
            ? `${created} ${createdWord(created)}${skipped > 0 ? ` · ${skipped} ya ${skipped === 1 ? 'existía' : 'existían'}${extras ? `, se ${skipped === 1 ? 'completó' : 'completaron'}` : ''}` : ''}`
            : state === 'active'
              ? shown === 0
                  ? inventory
                      ? 'Abriendo Inventario…'
                      : extras
                        ? 'Abriendo opciones globales…'
                        : combos
                          ? 'Armando combos…'
                          : category.status === 'created'
                            ? 'Creando categoría…'
                            : 'Abriendo la categoría…'
                  : `${createdShown} de ${created} ${createdWord(created)}`
              : state === 'waiting'
                ? 'Guardando…'
                : `${category.products.length} ${noun(category.products.length)} en espera`

    return (
        <li className="relative flex gap-3.5 pb-4 last:pb-0">
            {/* Conector vertical: se llena de verde cuando la categoría terminó. */}
            {!isLast && (
                <span className="absolute bottom-0 left-[15px] top-9 w-0.5 overflow-hidden rounded-full bg-[#E3EAF4]">
                    <motion.span
                        className="block h-full w-full origin-top bg-[#23814C]"
                        initial={false}
                        animate={{ scaleY: state === 'done' ? 1 : 0 }}
                        transition={
                            reducedMotion ? { duration: 0 } : { duration: 0.35, ease: 'easeOut' }
                        }
                    />
                </span>
            )}

            <Node state={state} reducedMotion={reducedMotion} />

            <motion.div
                layout={reducedMotion ? false : 'position'}
                className={`min-w-0 flex-1 rounded-2xl border px-3.5 py-3 transition-colors duration-300 ${
                    state === 'active'
                        ? 'border-[#C9D7EA] bg-white shadow-[0_16px_36px_-28px_rgba(16,34,74,.7)]'
                        : state === 'done'
                          ? 'border-transparent bg-[#F6FAF7]'
                          : 'border-transparent bg-transparent'
                }`}
            >
                <div className="flex items-center gap-2">
                    <p
                        className={`min-w-0 truncate text-sm font-bold ${state === 'queued' ? 'text-[#8996A9]' : 'text-[#10224A]'}`}
                    >
                        {category.name}
                    </p>
                    <span
                        className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-[.08em] ${
                            category.status === 'created'
                                ? 'bg-[#EAF0FF] text-[#2451C5]'
                                : 'bg-[#EEF2F8] text-[#65738A]'
                        } ${state === 'queued' ? 'opacity-60' : ''}`}
                    >
                        {inventory
                            ? 'Inventario'
                            : extras
                              ? 'Opciones globales'
                              : combos
                                ? 'Productos'
                                : category.status === 'created'
                                  ? 'Nueva'
                                  : 'Ya existía'}
                    </span>
                </div>
                <AnimatePresence mode="wait" initial={false}>
                    <motion.p
                        key={state === 'active' && shown > 0 ? 'counting' : detail}
                        initial={reducedMotion ? false : { opacity: 0, y: 3 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -3 }}
                        transition={{ duration: 0.14 }}
                        className={`mt-0.5 text-xs tabular-nums ${state === 'done' ? 'font-semibold text-[#23814C]' : state === 'active' ? 'font-semibold text-[#2451C5]' : 'text-[#8996A9]'}`}
                    >
                        {detail}
                    </motion.p>
                </AnimatePresence>

                <AnimatePresence initial={false}>
                    {state === 'active' && shown > 0 && (
                        <motion.div
                            key="products"
                            initial={reducedMotion ? false : { height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                            className="overflow-hidden"
                        >
                            <ul className="mt-2.5 space-y-1 border-t border-[#EEF2F8] pt-2.5">
                                {hiddenBefore > 0 && (
                                    <li className="text-[11px] font-semibold text-[#A0ACBD]">
                                        +{hiddenBefore} antes
                                    </li>
                                )}
                                <AnimatePresence initial={false} mode="popLayout">
                                    {visible.map((product, index) => (
                                        <motion.li
                                            key={`${product.name}-${hiddenBefore + index}`}
                                            layout={reducedMotion ? false : 'position'}
                                            initial={reducedMotion ? false : { opacity: 0, x: -10 }}
                                            animate={{ opacity: 1, x: 0 }}
                                            exit={{ opacity: 0, transition: { duration: 0.08 } }}
                                            transition={SPRING}
                                            className="flex items-center gap-2 text-xs"
                                        >
                                            <ProductTick
                                                skipped={product.skipped}
                                                reducedMotion={reducedMotion}
                                            />
                                            <span
                                                className={`min-w-0 truncate ${product.skipped ? 'text-[#8996A9]' : 'font-semibold text-[#243556]'}`}
                                            >
                                                {product.name}
                                            </span>
                                            {product.skipped && (
                                                <span className="shrink-0 text-[11px] text-[#A0ACBD]">
                                                    {recipes
                                                        ? 'ya existía, se asignó'
                                                        : extras
                                                          ? 'ya existía, se completó'
                                                          : combos
                                                            ? 'ya existía, no se cambió'
                                                            : ingredients
                                                              ? 'ya estaba en Inventario'
                                                              : 'ya existía, no se duplicó'}
                                                </span>
                                            )}
                                        </motion.li>
                                    ))}
                                </AnimatePresence>
                            </ul>
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>
        </li>
    )
}

function Node({ state, reducedMotion }: { state: RowState; reducedMotion: boolean }) {
    return (
        <span
            className="relative z-[1] mt-1.5 grid size-8 shrink-0 place-items-center"
            aria-hidden="true"
        >
            {state === 'active' && !reducedMotion && (
                <motion.span
                    className="absolute inset-0 rounded-full bg-[#2451C5]/20"
                    animate={{ scale: [1, 1.45], opacity: [0.6, 0] }}
                    transition={{ duration: 1.2, repeat: Infinity, ease: 'easeOut' }}
                />
            )}
            <AnimatePresence initial={false} mode="popLayout">
                {state === 'done' ? (
                    <motion.span
                        key="done"
                        initial={reducedMotion ? false : { scale: 0.3 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 520, damping: 22 }}
                        className="grid size-8 place-items-center rounded-full bg-[#23814C]"
                    >
                        <DrawnCheck className="size-4" reducedMotion={reducedMotion} />
                    </motion.span>
                ) : (
                    <motion.span
                        key="pending"
                        exit={{ scale: 0.5, opacity: 0, transition: { duration: 0.1 } }}
                        className={`grid size-8 place-items-center rounded-full border-2 bg-white transition-colors duration-300 ${
                            state === 'active' || state === 'waiting'
                                ? 'border-[#2451C5]'
                                : 'border-[#D7E1EF]'
                        }`}
                    >
                        {state === 'active' || state === 'waiting' ? (
                            <span className="size-2.5 rounded-full bg-[#2451C5]" />
                        ) : (
                            <span className="size-2 rounded-full bg-[#D7E1EF]" />
                        )}
                    </motion.span>
                )}
            </AnimatePresence>
        </span>
    )
}

function ProductTick({ skipped, reducedMotion }: { skipped: boolean; reducedMotion: boolean }) {
    if (skipped)
        return (
            <span className="grid size-4 shrink-0 place-items-center rounded-full bg-[#EEF2F8] text-[#A0ACBD]">
                <span className="h-0.5 w-2 rounded-full bg-current" />
            </span>
        )
    return (
        <motion.span
            initial={reducedMotion ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: 'spring', stiffness: 640, damping: 20, delay: 0.05 }}
            className="grid size-4 shrink-0 place-items-center rounded-full bg-[#E5F4EC] text-[#23814C]"
        >
            <svg viewBox="0 0 12 12" className="size-2.5" fill="none" aria-hidden="true">
                <path
                    d="M2.5 6.2l2.2 2.2L9.5 3.6"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                />
            </svg>
        </motion.span>
    )
}

function SaveFailed({ message, lines }: { message: string; lines: string[] }) {
    return (
        <div
            role="alert"
            className="flex gap-3.5 rounded-2xl border border-[#F5C2C0] bg-[#FDF3F2] p-4 sm:p-5"
        >
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#FDE2E0] text-[#B42318]">
                <AlertTriangle className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
                <p className="text-sm font-bold text-[#7A1A12]">No se guardó ningún producto</p>
                {lines.length > 0 ? (
                    <>
                        <p className="mt-1 text-xs leading-5 text-[#8E2A20]">{message}</p>
                        <ul className="mt-2 space-y-1.5">
                            {lines.map((line) => (
                                <li
                                    key={line}
                                    className="flex gap-2 text-xs font-semibold leading-5 text-[#7A1A12]"
                                >
                                    <span
                                        className="mt-[7px] size-1.5 shrink-0 rounded-full bg-[#B42318]"
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0 break-words">{line}</span>
                                </li>
                            ))}
                        </ul>
                        <p className="mt-2.5 text-xs leading-5 text-[#8E2A20]">
                            Tus cambios siguen en la revisión: ahí te marcamos qué corregir.
                        </p>
                    </>
                ) : (
                    <p className="mt-1 text-xs leading-5 text-[#8E2A20]">
                        {message} Tus cambios siguen en la revisión: vuelve e inténtalo otra vez.
                    </p>
                )}
            </div>
        </div>
    )
}
