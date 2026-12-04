/* eslint-disable @next/next/no-img-element -- External demo imagery keeps the landing independent from missing local assets. */

'use client'

import { Minus, Plus, RotateCcw, Send } from 'lucide-react'
import { useMemo, useState } from 'react'
import { LoyaltyCard } from '@/app/components/loyalty/LoyaltyCard'
import {
    DESIGN_TEMPLATES,
    LOYALTY_TEMPLATES,
    designFromTemplate,
    type DesignTemplate,
} from '@/app/components/loyalty/loyaltyDesign'

// Menú y tarjeta de demostración: nada de esto se guarda ni se envía.

type Product = {
    id: string
    category: string
    name: string
    description: string
    price: number
    image: string
    alt: string
}

const products: Product[] = [
    {
        id: 'clasica',
        category: 'Hamburguesas',
        name: 'Clásica',
        description: 'Carne, queso, lechuga, tomate y aderezo.',
        price: 129,
        image: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=320&q=80',
        alt: 'Hamburguesa clásica con queso',
    },
    {
        id: 'bbq',
        category: 'Hamburguesas',
        name: 'BBQ Bacon',
        description: 'Carne, queso, tocino y salsa BBQ.',
        price: 159,
        image: 'https://images.unsplash.com/photo-1553979459-d2229ba7433b?w=320&q=80',
        alt: 'Hamburguesa BBQ con tocino',
    },
    {
        id: 'wings',
        category: 'Wings',
        name: '6 Wings',
        description: 'Alitas crujientes. Elige tu salsa.',
        price: 119,
        image: 'https://images.unsplash.com/photo-1527477396000-e27163b481c2?w=320&q=80',
        alt: 'Alitas de pollo con salsa',
    },
    {
        id: 'papas',
        category: 'Extras',
        name: 'Papas',
        description: 'Papas crujientes con sal de la casa.',
        price: 49,
        image: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?w=320&q=80',
        alt: 'Papas fritas crujientes',
    },
]

const categories = ['Todos', 'Hamburguesas', 'Wings', 'Extras']
const STAMPS_REQUIRED = 8
const STARTING_STAMPS = 6
const DELIVERY_FEE = 35
const REWARD_LABEL = 'Una Clásica gratis'

type Cart = Record<string, number>
type Mode = 'pickup' | 'delivery'

const money = (amount: number) => `$${amount.toLocaleString('es-MX')}`

export default function StampDemo() {
    const [category, setCategory] = useState('Todos')
    const [cart, setCart] = useState<Cart>({ bbq: 1 })
    const [mode, setMode] = useState<Mode>('delivery')
    const [stamps, setStamps] = useState(STARTING_STAMPS)
    const [animateFrom, setAnimateFrom] = useState<number | null>(null)
    const [template, setTemplate] = useState<DesignTemplate>('clasica')
    const [sentCount, setSentCount] = useState(0)

    const design = useMemo(() => {
        const next = designFromTemplate(template, 'La Esquina')
        next.stamp.icon = 'burger'
        return next
    }, [template])

    const visible =
        category === 'Todos' ? products : products.filter((p) => p.category === category)
    const subtotal = products.reduce((sum, p) => sum + p.price * (cart[p.id] ?? 0), 0)
    const itemCount = Object.values(cart).reduce((sum, qty) => sum + qty, 0)
    const fee = mode === 'delivery' && itemCount > 0 ? DELIVERY_FEE : 0
    const total = subtotal + fee
    const complete = stamps >= STAMPS_REQUIRED

    function changeQuantity(id: string, delta: number) {
        setCart((current) => {
            const next = Math.max((current[id] ?? 0) + delta, 0)
            const updated = { ...current }
            if (next) updated[id] = next
            else delete updated[id]
            return updated
        })
    }

    function sendOrder() {
        if (!itemCount || complete) return
        setAnimateFrom(stamps)
        setStamps((current) => Math.min(current + 1, STAMPS_REQUIRED))
        setSentCount((count) => count + 1)
        setCart({})
    }

    function chooseTemplate(next: DesignTemplate) {
        setAnimateFrom(null)
        setTemplate(next)
    }

    function reset() {
        setAnimateFrom(null)
        setStamps(STARTING_STAMPS)
        setSentCount(0)
        setCart({ bbq: 1 })
        setMode('delivery')
    }

    let status = `Ana lleva ${stamps} de ${STAMPS_REQUIRED} sellos. Arma un pedido y envíalo.`
    if (complete) {
        status = `Tarjeta completa. En su siguiente pedido, “${REWARD_LABEL.toLowerCase()}” se aplica al pagar.`
    } else if (sentCount > 0) {
        status = `Pedido enviado al WhatsApp de La Esquina. +1 sello: ${stamps} de ${STAMPS_REQUIRED}.`
    }

    return (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-12">
            {/* Menú público de ejemplo */}
            <div className="overflow-hidden rounded-3xl border border-[#dce5f3] bg-white">
                <div className="flex items-center justify-between gap-4 border-b border-[#eef2f8] px-5 py-4 sm:px-6">
                    <div>
                        <p className="font-display text-lg font-semibold tracking-[-0.03em]">
                            La Esquina
                        </p>
                        <p className="text-xs text-[#65738a]">pedilo.mx/la-esquina</p>
                    </div>
                    <span className="flex items-center gap-2 text-xs font-bold text-[#23814c]">
                        <span className="size-2 rounded-full bg-[#23814c]" aria-hidden="true" />{' '}
                        Abierto
                    </span>
                </div>

                <div
                    className="flex gap-2 overflow-x-auto px-5 pt-4 sm:px-6"
                    role="group"
                    aria-label="Categorías del menú"
                >
                    {categories.map((item) => (
                        <button
                            key={item}
                            type="button"
                            aria-pressed={category === item}
                            onClick={() => setCategory(item)}
                            className={`shrink-0 rounded-lg px-3.5 py-2 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5] ${category === item ? 'bg-[#12234a] text-white' : 'border border-[#dce5f3] text-[#65738a] hover:text-[#12234a]'}`}
                        >
                            {item}
                        </button>
                    ))}
                </div>

                <ul className="mt-2 divide-y divide-[#eef2f8] px-5 sm:px-6">
                    {visible.map((product) => {
                        const qty = cart[product.id] ?? 0
                        return (
                            <li key={product.id} className="flex items-center gap-4 py-4">
                                <img
                                    src={product.image}
                                    alt={product.alt}
                                    width={160}
                                    height={160}
                                    loading="lazy"
                                    className="size-16 shrink-0 rounded-xl bg-[#eef3fb] object-cover sm:size-20"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="font-bold">{product.name}</p>
                                    <p className="text-sm leading-snug text-[#65738a]">
                                        {product.description}
                                    </p>
                                    <p className="mt-1 text-sm font-bold tabular-nums">
                                        {money(product.price)}
                                    </p>
                                </div>
                                {qty > 0 ? (
                                    <div className="flex items-center gap-1 rounded-xl border border-[#dce5f3] p-1">
                                        <button
                                            data-tooltip="Quita una unidad"
                                            type="button"
                                            onClick={() => changeQuantity(product.id, -1)}
                                            aria-label={`Quitar un ${product.name}`}
                                            className="grid size-9 place-items-center rounded-lg text-[#65738a] transition-colors hover:bg-[#eaf0ff] hover:text-[#2451c5]"
                                        >
                                            <Minus className="size-4" />
                                        </button>
                                        <span
                                            className="min-w-6 text-center text-sm font-bold tabular-nums"
                                            aria-live="polite"
                                        >
                                            {qty}
                                        </span>
                                        <button
                                            data-tooltip="Agrega una unidad"
                                            type="button"
                                            onClick={() => changeQuantity(product.id, 1)}
                                            aria-label={`Agregar otro ${product.name}`}
                                            className="grid size-9 place-items-center rounded-lg bg-[#2451c5] text-white transition-colors hover:bg-[#1e40af]"
                                        >
                                            <Plus className="size-4" />
                                        </button>
                                    </div>
                                ) : (
                                    <button
                                        data-tooltip="Agrega este producto al pedido"
                                        type="button"
                                        onClick={() => changeQuantity(product.id, 1)}
                                        aria-label={`Agregar ${product.name}`}
                                        className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#2451c5] text-white transition-colors hover:bg-[#1e40af] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5]"
                                    >
                                        <Plus className="size-5" />
                                    </button>
                                )}
                            </li>
                        )
                    })}
                </ul>

                <div className="border-t border-[#eef2f8] bg-[#f8fafe] px-5 py-5 sm:px-6">
                    <div
                        role="radiogroup"
                        aria-label="¿Cómo recibes tu pedido?"
                        className="grid grid-cols-2 overflow-hidden rounded-xl border border-[#dce5f3] bg-white text-sm font-bold"
                    >
                        {(
                            [
                                ['pickup', 'Paso a recoger'],
                                ['delivery', `A domicilio · ${money(DELIVERY_FEE)}`],
                            ] as const
                        ).map(([value, label]) => (
                            <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={mode === value}
                                onClick={() => setMode(value)}
                                className={`min-h-11 px-3 transition-colors ${mode === value ? 'bg-[#eaf0ff] text-[#2451c5]' : 'text-[#65738a] hover:text-[#12234a]'}`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    {mode === 'delivery' && (
                        <p className="mt-2 text-xs text-[#65738a]">
                            Envío calculado para Calle Roble 214 · 3.2 km de La Esquina.
                        </p>
                    )}
                    <button
                        type="button"
                        onClick={sendOrder}
                        disabled={!itemCount || complete}
                        className="mt-4 flex min-h-13 w-full items-center justify-between gap-3 rounded-xl bg-[#2451c5] px-5 py-3.5 text-left font-bold text-white transition-colors hover:bg-[#1e40af] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5] disabled:cursor-not-allowed disabled:bg-[#8996a9]"
                    >
                        <span className="flex items-center gap-2">
                            <Send className="size-4" aria-hidden="true" />
                            {complete
                                ? 'Tarjeta completa'
                                : itemCount
                                  ? 'Enviar pedido'
                                  : 'Agrega algo del menú'}
                        </span>
                        <span className="tabular-nums">{money(total)}</span>
                    </button>
                </div>
            </div>

            {/* Tarjeta de lealtad real (componente del producto) */}
            <div className="flex flex-col">
                <LoyaltyCard
                    design={design}
                    stampsCount={stamps}
                    stampsRequired={STAMPS_REQUIRED}
                    rewardAvailable={complete}
                    rewardLabel={REWARD_LABEL}
                    restaurantName="La Esquina"
                    customerFirstName="Ana"
                    animateFrom={animateFrom}
                    className="w-full"
                />
                <p
                    className="mt-5 min-h-12 text-base font-semibold leading-6 text-[#12234a]"
                    aria-live="polite"
                >
                    {status}
                </p>
                {(sentCount > 0 || complete) && (
                    <button
                        type="button"
                        onClick={reset}
                        className="mt-1 inline-flex w-fit items-center gap-2 text-sm font-bold text-[#2451c5] hover:underline hover:underline-offset-4"
                    >
                        <RotateCcw className="size-4" aria-hidden="true" /> Empezar de nuevo
                    </button>
                )}

                <fieldset className="mt-8 border-t border-[#dce5f3] pt-6">
                    <legend className="sr-only">Diseño de la tarjeta</legend>
                    <p className="text-sm font-bold text-[#12234a]">Cada negocio diseña la suya</p>
                    <div className="mt-3 flex flex-wrap gap-2">
                        {DESIGN_TEMPLATES.map((key) => (
                            <button
                                key={key}
                                type="button"
                                aria-pressed={template === key}
                                onClick={() => chooseTemplate(key)}
                                className={`min-h-10 rounded-lg px-3.5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5] ${template === key ? 'bg-[#12234a] text-white' : 'border border-[#dce5f3] bg-white text-[#65738a] hover:text-[#12234a]'}`}
                            >
                                {LOYALTY_TEMPLATES[key].label}
                            </button>
                        ))}
                    </div>
                    <p className="mt-4 max-w-md text-sm leading-6 text-[#65738a]">
                        Tú eliges cuántos sellos pide la tarjeta y el premio: un porcentaje de
                        descuento, un monto fijo o un producto gratis.
                    </p>
                </fieldset>
            </div>
        </div>
    )
}
