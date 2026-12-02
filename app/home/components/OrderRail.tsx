'use client'

import { Bike, Check, MapPin, Navigation, Store } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { LoyaltyCard } from '@/app/components/loyalty/LoyaltyCard'
import { designFromTemplate } from '@/app/components/loyalty/loyaltyDesign'

// El recorrido del pedido #1042 de la portada, etapa por etapa. Datos de demostración.

const tiers = [
    { upTo: 2, fee: 25 },
    { upTo: 4, fee: 35 },
    { upTo: 6, fee: 50 },
]

function MenuDetail() {
    return (
        <div className="rounded-2xl border border-[#dce5f3] bg-white">
            {[
                {
                    name: 'BBQ Bacon',
                    note: 'Carne, queso, tocino y salsa BBQ',
                    price: '$159',
                    qty: 2,
                },
                { name: 'Papas', note: 'Sal de la casa', price: '$49', qty: 1 },
            ].map((item) => (
                <div
                    key={item.name}
                    className="flex items-center gap-4 border-b border-[#eef2f8] px-5 py-4 last:border-0"
                >
                    <div className="min-w-0 flex-1">
                        <p className="font-bold">{item.name}</p>
                        <p className="truncate text-sm text-[#65738a]">{item.note}</p>
                    </div>
                    <span className="text-sm font-bold tabular-nums">{item.price}</span>
                    <span className="grid size-8 place-items-center rounded-lg bg-[#2451c5] text-sm font-bold text-white tabular-nums">
                        {item.qty}
                    </span>
                </div>
            ))}
            <div className="flex flex-wrap gap-2 border-t border-[#eef2f8] px-5 py-4 text-sm">
                <span className="rounded-lg border border-[#dce5f3] px-3 py-1.5 text-[#65738a] line-through decoration-[#8996a9]">
                    Cebolla
                </span>
                <span className="rounded-lg bg-[#eaf0ff] px-3 py-1.5 font-semibold text-[#2451c5]">
                    + Extra queso $15
                </span>
            </div>
        </div>
    )
}

function DeliveryDetail() {
    return (
        <div className="grid w-full max-w-[580px] gap-5 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-center">
            <div
                className="relative aspect-square w-full max-w-[340px] overflow-hidden rounded-2xl border border-[#dce5f3] bg-[#eef3fb] [background-image:linear-gradient(#dfe7f4_1px,transparent_1px),linear-gradient(90deg,#dfe7f4_1px,transparent_1px)] [background-size:34px_34px]"
                role="img"
                aria-label="Mapa de ejemplo: tres zonas de entrega alrededor del restaurante y la casa de Ana a 3.2 km"
            >
                {tiers
                    .slice()
                    .reverse()
                    .map((tier) => (
                        <span
                            key={tier.upTo}
                            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-dashed border-[#2451c5]/55!"
                            style={{
                                width: `${(tier.upTo / 6) * 92}%`,
                                height: `${(tier.upTo / 6) * 92}%`,
                            }}
                        />
                    ))}
                <span className="absolute left-1/2 top-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-[#12234a] text-white">
                    <Store className="size-4" aria-hidden="true" />
                </span>
                <span className="absolute left-[71%] top-[30%] grid size-8 -translate-x-1/2 -translate-y-full place-items-end justify-center text-[#2451c5]">
                    <MapPin className="size-8 fill-white" aria-hidden="true" />
                </span>
                <span className="absolute left-[71%] top-[31%] -translate-x-1/2 whitespace-nowrap rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#12234a]">
                    Ana · 3.2 km
                </span>
            </div>
            <div>
                <p className="text-sm font-semibold text-[#65738a]">Tus tarifas</p>
                <dl className="mt-2 divide-y divide-[#dce5f3] border-y border-[#dce5f3]">
                    {tiers.map((tier) => (
                        <div
                            key={tier.upTo}
                            className={`flex justify-between py-2.5 text-sm ${tier.upTo === 4 ? 'font-bold text-[#2451c5]' : 'text-[#34425f]'}`}
                        >
                            <dt>Hasta {tier.upTo} km</dt>
                            <dd className="tabular-nums">${tier.fee}</dd>
                        </div>
                    ))}
                </dl>
                <p className="mt-3 text-sm text-[#65738a]">
                    Más lejos de 6 km, no se ofrece envío.
                </p>
            </div>
        </div>
    )
}

function WhatsAppDetail() {
    return (
        <div className="max-w-[380px] rounded-2xl rounded-tl-[4px] bg-[#e4f4e9] p-5 text-[15px] leading-relaxed text-[#173b25]">
            <p className="font-bold">Pedido #1042 · Ana López</p>
            <p>A domicilio · Calle Roble 214, Del Valle</p>
            <div className="my-3 border-y border-[#c9e5d2]! py-3">
                <p>2 × BBQ Bacon — $318</p>
                <p>1 × Papas · extra queso — $64</p>
                <p>Envío 3.2 km — $35</p>
            </div>
            <p className="font-bold">Total: $417</p>
        </div>
    )
}

function CourierDetail() {
    return (
        <div className="max-w-[360px] overflow-hidden rounded-2xl border border-[#dce5f3] bg-white">
            <div className="border-b border-[#eef2f8] px-5 py-4">
                <p className="text-xs font-semibold text-[#65738a]">Entrega de La Esquina</p>
                <p className="mt-1 font-display text-xl font-semibold tracking-[-0.03em]">
                    Recoge el pedido
                </p>
            </div>
            <dl className="space-y-3 px-5 py-4 text-sm">
                <div className="flex items-start gap-3">
                    <Store className="mt-0.5 size-4 text-[#65738a]" aria-hidden="true" />
                    <div>
                        <dt className="font-bold">La Esquina</dt>
                        <dd className="text-[#65738a]">Av. Juárez 88</dd>
                    </div>
                </div>
                <div className="flex items-start gap-3">
                    <Navigation className="mt-0.5 size-4 text-[#2451c5]" aria-hidden="true" />
                    <div>
                        <dt className="font-bold">Ana López · 3.2 km</dt>
                        <dd className="text-[#65738a]">Calle Roble 214, Del Valle</dd>
                    </div>
                </div>
                <div className="flex justify-between border-t border-[#eef2f8] pt-3">
                    <dt className="text-[#65738a]">Cobras al cliente</dt>
                    <dd className="font-bold tabular-nums">$417</dd>
                </div>
            </dl>
            <div className="px-5 pb-5">
                <span className="flex min-h-11 items-center justify-center rounded-xl bg-[#2451c5] text-sm font-bold text-white">
                    Tomar entrega
                </span>
            </div>
        </div>
    )
}

function TrackingDetail() {
    const statuses = [
        { label: 'Aceptado', time: '12:44', done: true },
        { label: 'En preparación', time: '12:46', done: true },
        { label: 'En camino', time: '12:58', done: true },
        { label: 'Entregado', time: '13:14', done: true },
    ]
    return (
        <ol className="ml-[10px] max-w-[360px] border-l border-[#dce5f3] pl-6">
            {statuses.map((status) => (
                <li key={status.label} className="relative pb-5 last:pb-0">
                    <span className="absolute -left-[33px] top-0.5 grid size-[18px] place-items-center rounded-full bg-[#2451c5] text-white">
                        <Check className="size-3" aria-hidden="true" />
                    </span>
                    <div className="flex items-baseline justify-between gap-6">
                        <span className="font-bold">{status.label}</span>
                        <span className="font-mono text-xs text-[#8996a9]">{status.time}</span>
                    </div>
                </li>
            ))}
        </ol>
    )
}

function StampDetail() {
    // La misma tarjeta real del demo de abajo (plantilla Clásica con sello de hamburguesa).
    const design = useMemo(() => {
        const next = designFromTemplate('clasica', 'La Esquina')
        next.stamp.icon = 'burger'
        return next
    }, [])
    return (
        <LoyaltyCard
            design={design}
            stampsCount={7}
            stampsRequired={8}
            rewardAvailable={false}
            rewardLabel="Una Clásica gratis"
            restaurantName="La Esquina"
            customerFirstName="Ana"
            className="w-full max-w-[420px]"
        />
    )
}

type Stage = { key: string; short: string; title: string; body: string; detail: ReactNode }

const stages: Stage[] = [
    {
        key: 'menu',
        short: 'Menú',
        title: 'Ana abre tu enlace y elige',
        body: 'Ve fotos, precios y opciones. Quita la cebolla, agrega queso extra. No descarga nada.',
        detail: <MenuDetail />,
    },
    {
        key: 'envio',
        short: 'Envío',
        title: 'Marca su casa y ve cuánto cuesta el envío',
        body: 'Tú pones la ubicación de tu cocina, hasta dónde entregas y cuánto cobras por distancia. Pedilo calcula el envío antes de que Ana mande el pedido.',
        detail: <DeliveryDetail />,
    },
    {
        key: 'whatsapp',
        short: 'WhatsApp',
        title: 'Te llega completo a WhatsApp',
        body: 'Productos, cambios, dirección, envío y total en un solo mensaje. También aparece en tu panel y en la comanda de cocina.',
        detail: <WhatsAppDetail />,
    },
    {
        key: 'repartidor',
        short: 'Repartidor',
        title: 'Se lo mandas a tu repartidor',
        body: 'Tu repartidor recibe un enlace privado. Toma la entrega, ve el mapa y sabe cuánto cobrar. Sin app y sin cuenta.',
        detail: <CourierDetail />,
    },
    {
        key: 'entregado',
        short: 'Entregado',
        title: 'Lo sigues sin llamar a nadie',
        body: 'Cuando tu repartidor marca “en camino” y “entregado”, lo ves al momento en tus pedidos.',
        detail: <TrackingDetail />,
    },
    {
        key: 'sello',
        short: 'Sello',
        title: 'Y Ana gana su sello',
        body: 'Le das su sello con un toque y le llega su tarjeta por WhatsApp. Al completarla, su premio se aplica al pagar.',
        detail: <StampDetail />,
    },
]

function StageText({ stage }: { stage: Stage }) {
    return (
        <div>
            <h3 className="max-w-md font-display text-2xl font-semibold leading-tight tracking-[-0.035em] text-balance sm:text-[2rem]">
                {stage.title}
            </h3>
            <p className="mt-4 max-w-md text-base leading-7 text-[#4a5878]">{stage.body}</p>
        </div>
    )
}

export default function OrderRail() {
    const [active, setActive] = useState(0)

    // El enlace "Delivery" del menú abre directo la etapa de envío.
    useEffect(() => {
        const sync = () => {
            if (window.location.hash === '#delivery') setActive(1)
        }
        sync()
        window.addEventListener('hashchange', sync)
        return () => window.removeEventListener('hashchange', sync)
    }, [])

    return (
        <>
            {/* Escritorio: riel de etapas + panel */}
            <div className="hidden lg:block">
                <div role="tablist" aria-label="Etapas del pedido" className="grid grid-cols-6">
                    {stages.map((stage, index) => {
                        const selected = index === active
                        return (
                            <button
                                key={stage.key}
                                id={`rail-tab-${stage.key}`}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                aria-controls={`rail-panel-${stage.key}`}
                                onClick={() => setActive(index)}
                                className={`group relative border-t-[3px] px-1 pb-4 pt-4 text-left transition-[border-color] duration-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5] ${index <= active ? 'border-t-[#2451c5]!' : 'border-t-[#12234a]! hover:border-t-[#8996a9]!'}`}
                            >
                                <span
                                    className={`block font-mono text-xs ${index <= active ? 'text-[#2451c5]' : 'text-[#65738a]'}`}
                                >
                                    {String(index + 1).padStart(2, '0')}
                                </span>
                                <span
                                    className={`mt-1 block text-[15px] font-bold ${selected ? 'text-[#12234a]' : 'text-[#65738a] group-hover:text-[#12234a]'}`}
                                >
                                    {stage.short}
                                </span>
                            </button>
                        )
                    })}
                </div>
                {stages.map((stage, index) => (
                    <div
                        key={stage.key}
                        id={`rail-panel-${stage.key}`}
                        role="tabpanel"
                        aria-labelledby={`rail-tab-${stage.key}`}
                        hidden={index !== active}
                        className="home-rail-panel mt-2 grid min-h-[400px] grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] items-center gap-16 rounded-3xl bg-[#f5f8fc] px-14 py-10"
                    >
                        <div>
                            <StageText stage={stage} />
                            <div className="mt-8 flex gap-3">
                                <button
                                    type="button"
                                    onClick={() => setActive(Math.max(0, index - 1))}
                                    disabled={index === 0}
                                    className="min-h-11 rounded-xl border border-[#dce5f3] bg-white px-4 text-sm font-bold text-[#12234a] transition-colors hover:border-[#8996a9] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Anterior
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setActive(Math.min(stages.length - 1, index + 1))
                                    }
                                    disabled={index === stages.length - 1}
                                    className="min-h-11 rounded-xl bg-[#12234a] px-4 text-sm font-bold text-white transition-colors hover:bg-[#2451c5] disabled:cursor-not-allowed disabled:opacity-40"
                                >
                                    Siguiente etapa
                                </button>
                            </div>
                        </div>
                        <div className="flex justify-center">{stage.detail}</div>
                    </div>
                ))}
            </div>

            {/* Móvil: el mismo recorrido, etapa tras etapa */}
            <ol className="ml-4 space-y-12 border-l-2 border-[#12234a]! pl-8 lg:hidden">
                {stages.map((stage, index) => (
                    <li key={stage.key} className="relative space-y-6">
                        <span
                            className="absolute -left-[49px] top-0 grid size-8 place-items-center rounded-full bg-[#2451c5] font-mono text-xs font-medium text-white"
                            aria-hidden="true"
                        >
                            {index + 1}
                        </span>
                        <StageText stage={stage} />
                        <div className="overflow-hidden">{stage.detail}</div>
                    </li>
                ))}
            </ol>

            <p className="mt-8 flex items-center gap-2 text-sm text-[#65738a]">
                <Bike className="size-4 text-[#2451c5]" aria-hidden="true" />
                Pedilo no pone repartidores: tú usas a los tuyos y Pedilo organiza la entrega.
            </p>
        </>
    )
}
