'use client'

import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import type { PublicProduct } from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'
import { canQuickAdd, searchCatalog, type CatalogEntry } from './quickOrder'
import type { MostOrdered } from './mostOrdered'

const money = (value: number) => value.toLocaleString('es-MX', { minimumFractionDigits: 2 })
const priceOf = (product: PublicProduct) =>
    product.priceFinal ?? product.price_final ?? product.price

/** Ícono del botón: «+» con su animación al agregar, o el de opciones si abre el modal. */
function AddIcon({ product, feedback }: { product: PublicProduct; feedback: number }) {
    if (!canQuickAdd(product)) return <SlidersHorizontal className="size-3.5" aria-hidden="true" />
    return (
        <span key={feedback} className={feedback > 0 ? 'pedilo-cart-add-feedback' : undefined}>
            <Plus className="size-4" strokeWidth={2.5} aria-hidden="true" />
        </span>
    )
}

/**
 * Buscador de productos de «Nueva orden», pensado para el teclado: se escribe, ↑/↓ eligen,
 * Enter agrega (o abre las opciones) y deja el campo listo para el siguiente producto. Con el
 * campo vacío, Enter pasa a «Datos del cliente». Mientras hay búsqueda, los resultados ocupan
 * el lugar del catálogo (`children`).
 */
export function ProductQuickSearch({
    entries,
    onPick,
    onSubmitEmpty,
    autoFocus = false,
    trailing,
    children,
}: {
    entries: CatalogEntry[]
    /** Agrega el producto o abre su personalización. */
    onPick: (product: PublicProduct) => void
    /** Enter con el campo vacío. */
    onSubmitEmpty?: () => void
    autoFocus?: boolean
    /** Acciones junto al campo (p. ej. «Repetir pedido»). */
    trailing?: ReactNode
    children: ReactNode
}) {
    const listId = useId()
    const inputRef = useRef<HTMLInputElement>(null)
    const [query, setQuery] = useState('')
    const [highlight, setHighlight] = useState(0)
    const [feedback, setFeedback] = useState<{ id: string; count: number } | null>(null)
    const results = useMemo(() => searchCatalog(entries, query), [entries, query])
    const searching = query.trim().length > 0
    const active = Math.min(highlight, Math.max(results.length - 1, 0))

    function pick(product: PublicProduct) {
        onPick(product)
        if (canQuickAdd(product))
            setFeedback((current) => ({
                id: product.id,
                count: current?.id === product.id ? current.count + 1 : 1,
            }))
        setQuery('')
        setHighlight(0)
        inputRef.current?.focus()
    }

    return (
        <>
            <div className="flex items-center gap-2">
                <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#D7E1EF] bg-white px-3 focus-within:border-[#2451C5] focus-within:ring-4 focus-within:ring-[#2451C5]/10">
                    <Search className="size-4 shrink-0 text-[#8996A9]" aria-hidden="true" />
                    <span className="sr-only">Buscar producto</span>
                    <input
                        ref={inputRef}
                        data-cy="new-order-product-search"
                        role="combobox"
                        aria-expanded={searching}
                        aria-controls={listId}
                        aria-autocomplete="list"
                        aria-activedescendant={
                            searching && results[active] ? `${listId}-${active}` : undefined
                        }
                        autoFocus={autoFocus}
                        value={query}
                        onChange={(event) => {
                            setQuery(event.target.value)
                            setHighlight(0)
                        }}
                        onKeyDown={(event) => {
                            if (event.nativeEvent.isComposing) return
                            if (event.key === 'ArrowDown' && results.length > 0) {
                                event.preventDefault()
                                setHighlight((active + 1) % results.length)
                            } else if (event.key === 'ArrowUp' && results.length > 0) {
                                event.preventDefault()
                                setHighlight((active - 1 + results.length) % results.length)
                            } else if (event.key === 'Escape' && query) {
                                event.preventDefault()
                                setQuery('')
                            } else if (event.key === 'Enter' && !event.repeat) {
                                event.preventDefault()
                                if (searching) {
                                    const entry = results[active]
                                    if (entry) pick(entry.product)
                                } else onSubmitEmpty?.()
                            }
                        }}
                        placeholder="Buscar producto…"
                        autoComplete="off"
                        spellCheck={false}
                        className="min-w-0 flex-1 bg-transparent text-sm text-[#12234A] outline-none placeholder:text-[#8996A9]"
                    />
                    {query && (
                        <button
                            data-tooltip="Borra lo que escribiste"
                            type="button"
                            onClick={() => {
                                setQuery('')
                                inputRef.current?.focus()
                            }}
                            aria-label="Borrar búsqueda"
                            className="grid size-7 shrink-0 place-items-center rounded-lg text-[#8996A9] hover:bg-[#F5F8FC] hover:text-[#12234A]"
                        >
                            <X className="size-4" />
                        </button>
                    )}
                </label>
                {trailing}
            </div>
            {searching ? (
                results.length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-[#D7E1EF] bg-white px-4 py-6 text-center text-sm text-[#65738A]">
                        Ningún producto disponible coincide con «{query.trim()}».
                    </p>
                ) : (
                    <ul
                        id={listId}
                        role="listbox"
                        aria-label="Productos encontrados"
                        className="overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white"
                    >
                        {results.map(({ product, categoryName }, index) => (
                            <li
                                key={product.id}
                                id={`${listId}-${index}`}
                                role="option"
                                aria-selected={index === active}
                                data-cy="new-order-search-result"
                                onMouseEnter={() => setHighlight(index)}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => pick(product)}
                                className={`flex cursor-pointer items-center gap-3 border-b border-[#E8EEF6] px-4 py-3 last:border-b-0 ${index === active ? 'bg-[#F2F6FF]' : ''}`}
                            >
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold text-[#12234A]">
                                        {product.name}
                                    </span>
                                    <span className="block truncate text-xs text-[#65738A]">
                                        {categoryName}
                                        {canQuickAdd(product) ? '' : ' · con opciones'}
                                    </span>
                                </span>
                                <span
                                    className={`shrink-0 text-sm font-bold ${product.discount ? 'text-[#16803D]' : 'text-[#1E40AF]'}`}
                                >
                                    ${money(priceOf(product))}
                                </span>
                                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#EEF3FF] text-[#2451C5]">
                                    <AddIcon
                                        product={product}
                                        feedback={feedback?.id === product.id ? feedback.count : 0}
                                    />
                                </span>
                            </li>
                        ))}
                    </ul>
                )
            ) : (
                children
            )}
        </>
    )
}

/** Atajo arriba del catálogo: lo que más se pide, a un toque. */
export function MostOrderedRow({
    mostOrdered,
    entries,
    onPick,
}: {
    mostOrdered: MostOrdered | undefined
    entries: CatalogEntry[]
    onPick: (product: PublicProduct) => void
}) {
    const [feedback, setFeedback] = useState<{ id: string; count: number } | null>(null)
    const products = useMemo(() => {
        if (!mostOrdered) return []
        const byId = new Map(entries.map(({ product }) => [product.id, product]))
        return mostOrdered.productIds
            .map((id) => byId.get(id))
            .filter((product): product is PublicProduct => Boolean(product))
            .slice(0, 6)
    }, [entries, mostOrdered])
    if (!mostOrdered || products.length === 0) return null

    return (
        <section aria-labelledby="most-ordered-title" data-cy="new-order-most-ordered">
            <h3
                id="most-ordered-title"
                className="mb-2 text-xs font-bold uppercase tracking-[.12em] text-[#65738A]"
            >
                {mostOrdered.period === 'today' ? 'Lo más pedido hoy' : 'Lo más pedido esta semana'}
            </h3>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                {products.map((product) => (
                    <button
                        key={product.id}
                        type="button"
                        onClick={() => {
                            onPick(product)
                            if (canQuickAdd(product))
                                setFeedback((current) => ({
                                    id: product.id,
                                    count: current?.id === product.id ? current.count + 1 : 1,
                                }))
                        }}
                        aria-label={`${canQuickAdd(product) ? 'Agregar al carrito:' : 'Seleccionar opciones para'} ${product.name}`}
                        className="flex min-h-11 max-w-56 shrink-0 items-center gap-2.5 rounded-xl border border-[#D7E1EF] bg-white py-2 pl-3 pr-2 text-left transition hover:border-[#B9CDFD] active:scale-[.98]"
                    >
                        <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-[#12234A]">
                                {product.name}
                            </span>
                            <span
                                className={`block text-xs font-bold ${product.discount ? 'text-[#16803D]' : 'text-[#1E40AF]'}`}
                            >
                                ${money(priceOf(product))}
                            </span>
                        </span>
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#EEF3FF] text-[#2451C5]">
                            <AddIcon
                                product={product}
                                feedback={feedback?.id === product.id ? feedback.count : 0}
                            />
                        </span>
                    </button>
                ))}
            </div>
        </section>
    )
}
