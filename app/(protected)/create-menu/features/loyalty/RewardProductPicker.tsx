'use client'

import { Check, ChevronDown, Gift, Search, Utensils } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { LoyaltyProgram } from '@/app/components/loyalty/loyaltyOwnerApi'
import { ProgressiveImage } from '../business-profile/ProgressiveImage'
import { isComboProduct, type Product } from '../product-management/product.types'
import { fieldError, fieldHint, fieldLabel } from './LoyaltyEditorFields'

// Selector del producto que se regala al completar la tarjeta. Reemplaza al <select> nativo:
// muestra foto, categoría y precio, permite buscar por nombre y deja claro qué se regala.

type RewardItem = {
    id: string
    name: string
    price: number
    imageUrl: string | null
    categoryName: string | null
    combo: boolean
    unavailable: boolean
}

type Group = { label: string | null; items: RewardItem[] }

const NO_CATEGORY = 'Sin categoría'
const LIST_MAX_HEIGHT = 'max-h-72'

const money = (value: number) =>
    `$${value.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const normalize = (value: string) =>
    value
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .toLowerCase()
        .trim()

function fromProduct(product: Product): RewardItem {
    return {
        id: product.id,
        name: product.name,
        price: Number(product.price) || 0,
        imageUrl: product.imageUrl,
        categoryName: product.categoryName?.trim() || null,
        combo: isComboProduct(product),
        unavailable: !product.isAvailable || product.active === false,
    }
}

function fromProgram(product: NonNullable<LoyaltyProgram['rewardProduct']>): RewardItem {
    return {
        id: product.id,
        name: product.name,
        price: Number(product.price) || 0,
        imageUrl: null,
        categoryName: null,
        combo: false,
        unavailable: !product.isAvailable,
    }
}

function groupItems(items: RewardItem[]): Group[] {
    // Sin categorías en los datos no tiene sentido encabezar la lista con "Sin categoría".
    if (!items.some((item) => item.categoryName)) return [{ label: null, items }]
    const groups = new Map<string, RewardItem[]>()
    for (const item of items) {
        const label = item.categoryName ?? NO_CATEGORY
        groups.set(label, [...(groups.get(label) ?? []), item])
    }
    return Array.from(groups, ([label, list]) => ({ label, items: list }))
}

function Thumb({ item, size }: { item: RewardItem | null; size: 'sm' | 'md' }) {
    const box = size === 'md' ? 'size-12 rounded-xl' : 'size-10 rounded-lg'
    const px = size === 'md' ? 48 : 40
    return (
        <span
            aria-hidden="true"
            className={`relative grid shrink-0 place-items-center overflow-hidden bg-[#EEF3FF] text-[#2451C5] ${box}`}
        >
            {item?.imageUrl ? (
                <ProgressiveImage
                    width={px}
                    height={px}
                    src={item.imageUrl}
                    alt=""
                    sizes={`${px}px`}
                    className="h-full w-full object-cover"
                    fallback={<Utensils className="size-4" />}
                />
            ) : item ? (
                <Utensils className="size-4" />
            ) : (
                <Gift className="size-5" />
            )}
        </span>
    )
}

export function RewardProductPicker({
    products,
    loading,
    failed,
    onRetry,
    value,
    fallback,
    stampsRequired,
    error,
    onChange,
}: {
    products: Product[] | undefined
    loading: boolean
    failed: boolean
    onRetry: () => void
    value: string | null
    /** Producto guardado en el programa: se muestra mientras la lista carga o si ya no existe. */
    fallback: LoyaltyProgram['rewardProduct']
    stampsRequired: number
    error?: string
    onChange: (productId: string) => void
}) {
    const id = useId()
    const labelId = `${id}-label`
    const hintId = `${id}-hint`
    const errorId = `${id}-error`
    const listboxId = `${id}-options`
    const optionId = (itemId: string) => `${id}-option-${itemId}`

    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('')
    const [active, setActive] = useState(0)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const searchRef = useRef<HTMLInputElement>(null)
    const panelRef = useRef<HTMLDivElement>(null)

    const items = useMemo(() => (products ?? []).map(fromProduct), [products])
    const selected = useMemo(() => {
        if (!value) return null
        const found = items.find((item) => item.id === value)
        if (found) return found
        return fallback && fallback.id === value ? fromProgram(fallback) : null
    }, [items, value, fallback])

    const groups = useMemo(() => {
        const term = normalize(query)
        const matches = term
            ? items.filter(
                  (item) =>
                      normalize(item.name).includes(term) ||
                      normalize(item.categoryName ?? '').includes(term),
              )
            : items
        return groupItems(matches)
    }, [items, query])
    const flat = useMemo(() => groups.flatMap((group) => group.items), [groups])

    // Al abrir: el cursor va a la búsqueda y la lista queda a la vista sin tener que hacer scroll.
    useEffect(() => {
        if (!open) return
        searchRef.current?.focus()
        panelRef.current?.scrollIntoView({ block: 'nearest' })
    }, [open])

    // Mantiene visible la opción resaltada al moverse con las flechas.
    useEffect(() => {
        if (!open || !flat[active]) return
        document.getElementById(optionId(flat[active].id))?.scrollIntoView({ block: 'nearest' })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active, open])

    function openPicker() {
        const index = flat.findIndex((item) => item.id === value)
        setActive(index >= 0 ? index : 0)
        setQuery('')
        setOpen(true)
    }

    function closePicker(returnFocus = true) {
        setOpen(false)
        setQuery('')
        if (returnFocus) triggerRef.current?.focus()
    }

    function choose(item: RewardItem) {
        onChange(item.id)
        closePicker()
    }

    function onSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
        if (event.key === 'ArrowDown') {
            event.preventDefault()
            setActive((current) => Math.min(current + 1, flat.length - 1))
        } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            setActive((current) => Math.max(current - 1, 0))
        } else if (event.key === 'Home') {
            event.preventDefault()
            setActive(0)
        } else if (event.key === 'End') {
            event.preventDefault()
            setActive(Math.max(flat.length - 1, 0))
        } else if (event.key === 'Enter') {
            // Nunca envía un formulario que envuelva al editor.
            event.preventDefault()
            if (flat[active]) choose(flat[active])
        } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closePicker()
        }
    }

    // Con un error visible la ayuda sobra: el error ya dice qué falta.
    const describedBy = error ? errorId : hintId

    const hint = (
        <p id={hintId} className={fieldHint}>
            {selected
                ? `Tu cliente lo recibe gratis al completar los ${stampsRequired} sellos.`
                : `Elige qué producto de tu menú se regala al completar los ${stampsRequired} sellos.`}
        </p>
    )

    let body
    if (loading && !selected) {
        body = (
            <div
                role="status"
                aria-label="Cargando productos"
                className="mt-1 flex min-h-[66px] animate-pulse items-center gap-3 rounded-xl border border-[#E3EAF6] bg-[#F6F9FE] px-3 py-2.5 motion-reduce:animate-none"
            >
                <span aria-hidden="true" className="size-12 shrink-0 rounded-xl bg-[#DCE7F4]" />
                <span aria-hidden="true" className="h-3 w-40 rounded bg-[#DCE7F4]" />
            </div>
        )
    } else if (failed && !selected) {
        body = (
            <p role="alert" className="mt-1 text-sm text-[#B42318]">
                No pudimos cargar tus productos.{' '}
                <button type="button" className="font-bold underline" onClick={onRetry}>
                    Reintentar
                </button>
            </p>
        )
    } else if (items.length === 0 && !selected) {
        body = (
            <p className="mt-1 rounded-xl border border-dashed border-[#BFCDE1] bg-[#FAFCFF] px-3 py-3 text-sm leading-6 text-[#65738A]">
                Aún no tienes productos. Crea uno en tu menú para poder regalarlo como premio.
            </p>
        )
    } else {
        body = (
            <div
                onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
                }}
            >
                <button
                    ref={triggerRef}
                    type="button"
                    id={id}
                    data-cy="loyalty-reward-product"
                    data-product-id={selected?.id ?? ''}
                    aria-haspopup="listbox"
                    aria-expanded={open}
                    aria-controls={open ? listboxId : undefined}
                    aria-labelledby={`${labelId} ${id}-value`}
                    aria-describedby={describedBy}
                    // Mantiene el foco en la búsqueda al cerrar con otro clic (Safari no enfoca botones).
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => (open ? closePicker() : openPicker())}
                    // `!` en los colores de borde de estado: globals.css fija `* { border-color }` sin
                    // capa y le gana a las utilidades de Tailwind.
                    className={`mt-1 flex min-h-[66px] w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15 ${
                        error
                            ? 'border-[#B42318]! bg-white'
                            : open
                              ? 'border-[#1E40AF]! bg-white'
                              : selected
                                ? 'border-[#D7E1EF] bg-white hover:border-[#9EB3D8]'
                                : 'border-dashed border-[#BFCDE1] bg-[#FAFCFF] hover:border-[#2451C5] hover:bg-[#F4F7FF]'
                    }`}
                >
                    <Thumb item={selected} size="md" />
                    <span id={`${id}-value`} className="min-w-0 flex-1">
                        {selected ? (
                            <>
                                <span className="block truncate text-sm font-bold text-[#12234A]">
                                    {selected.name}
                                </span>
                                <span className="mt-0.5 block truncate text-xs text-[#65738A]">
                                    {[selected.categoryName, money(selected.price)]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </span>
                            </>
                        ) : (
                            <>
                                <span className="block text-sm font-bold text-[#243556]">
                                    Elegir producto
                                </span>
                                <span className="mt-0.5 block text-xs text-[#65738A]">
                                    Busca en tu menú el producto que quieres regalar
                                </span>
                            </>
                        )}
                    </span>
                    {selected ? (
                        <span className="shrink-0 rounded-lg px-2 py-1.5 text-xs font-bold text-[#2451C5]">
                            Cambiar
                        </span>
                    ) : (
                        <ChevronDown
                            aria-hidden="true"
                            className={`size-4 shrink-0 text-[#65738A] transition-transform ${open ? 'rotate-180' : ''}`}
                        />
                    )}
                </button>

                {open ? (
                    <div
                        ref={panelRef}
                        className="mt-2 overflow-hidden rounded-xl border border-[#D7E1EF] bg-white"
                    >
                        <div className="relative border-b border-[#E8EEF6]">
                            <Search
                                aria-hidden="true"
                                className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[#8996A9]"
                            />
                            <input
                                ref={searchRef}
                                role="combobox"
                                data-cy="loyalty-reward-search"
                                aria-expanded="true"
                                aria-controls={listboxId}
                                aria-autocomplete="list"
                                aria-label="Buscar producto"
                                aria-activedescendant={
                                    flat[active] ? optionId(flat[active].id) : undefined
                                }
                                value={query}
                                placeholder="Buscar por nombre o categoría"
                                autoComplete="off"
                                onChange={(event) => {
                                    setQuery(event.target.value)
                                    setActive(0)
                                }}
                                onKeyDown={onSearchKeyDown}
                                className="min-h-11 w-full bg-transparent py-2.5 pl-10 pr-3 text-sm text-[#12234A] outline-none placeholder:text-[#A0ACBD] focus-visible:bg-[#F6F9FE]"
                            />
                        </div>
                        <div
                            id={listboxId}
                            role="listbox"
                            aria-label="Productos de tu menú"
                            // Evita que un clic en la barra de scroll cierre la lista.
                            onMouseDown={(event) => event.preventDefault()}
                            className={`${LIST_MAX_HEIGHT} overflow-y-auto overscroll-contain p-1`}
                        >
                            {flat.length === 0 ? (
                                <p className="px-3 py-3 text-sm text-[#65738A]">
                                    Sin resultados para “{query.trim()}”.
                                </p>
                            ) : (
                                groups.map((group) => (
                                    <div
                                        key={group.label ?? 'all'}
                                        role="group"
                                        aria-label={group.label ?? undefined}
                                    >
                                        {group.label ? (
                                            <p
                                                aria-hidden="true"
                                                className="px-2.5 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-[.13em] text-[#8996A9]"
                                            >
                                                {group.label}
                                            </p>
                                        ) : null}
                                        {group.items.map((item) => {
                                            const isActive = flat[active]?.id === item.id
                                            const isSelected = item.id === value
                                            return (
                                                <div
                                                    key={item.id}
                                                    id={optionId(item.id)}
                                                    role="option"
                                                    data-cy="loyalty-reward-option"
                                                    data-product-id={item.id}
                                                    aria-selected={isSelected}
                                                    onMouseEnter={() =>
                                                        setActive(
                                                            flat.findIndex(
                                                                (entry) => entry.id === item.id,
                                                            ),
                                                        )
                                                    }
                                                    onClick={() => choose(item)}
                                                    className={`flex min-h-[52px] cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 transition-colors ${
                                                        isActive ? 'bg-[#EEF3FF]' : ''
                                                    }`}
                                                >
                                                    <Thumb item={item} size="sm" />
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block truncate text-sm font-semibold text-[#12234A]">
                                                            {item.name}
                                                        </span>
                                                        {item.combo || item.unavailable ? (
                                                            <span className="mt-0.5 flex items-center gap-2 text-[11px] font-semibold">
                                                                {item.combo ? (
                                                                    <span className="text-[#5572B8]">
                                                                        Combo
                                                                    </span>
                                                                ) : null}
                                                                {item.unavailable ? (
                                                                    <span className="text-[#B45309]">
                                                                        Agotado
                                                                    </span>
                                                                ) : null}
                                                            </span>
                                                        ) : null}
                                                    </span>
                                                    <span className="shrink-0 text-sm font-bold text-[#1E40AF]">
                                                        {money(item.price)}
                                                    </span>
                                                    <span
                                                        aria-hidden="true"
                                                        className="grid size-4 shrink-0 place-items-center text-[#1E40AF]"
                                                    >
                                                        {isSelected ? (
                                                            <Check className="size-4" />
                                                        ) : null}
                                                    </span>
                                                </div>
                                            )
                                        })}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                ) : null}
            </div>
        )
    }

    return (
        <div className="min-w-0" data-cy="loyalty-reward-picker">
            <span id={labelId} className={`${fieldLabel} block`}>
                Producto que se regala
            </span>
            {body}
            {selected?.unavailable ? (
                <p className="mt-1 block text-xs font-semibold text-[#B45309]">
                    Este producto está agotado. Tus clientes no podrán canjear el premio hasta que
                    vuelva a estar disponible.
                </p>
            ) : null}
            {error ? (
                <span id={errorId} role="alert" className={fieldError}>
                    {error}
                </span>
            ) : (
                hint
            )}
        </div>
    )
}
