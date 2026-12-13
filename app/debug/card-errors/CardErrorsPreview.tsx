'use client'

import { useState, type ReactNode } from 'react'
import { CheckCircle2, Wallet } from 'lucide-react'
import { DashboardCardError } from '@/app/(protected)/dashboard/components/DashboardCardError'
import { DashboardErrorState } from '@/app/(protected)/dashboard/components/DashboardErrorState'
import { SalesKpiCard } from '@/app/(protected)/dashboard/features/dashboard-sales/SalesKpiCard'
import { TrendKpiCard } from '@/app/(protected)/dashboard/features/dashboard-sales/TrendKpiCard'
import { AverageTicketKpiCard } from '@/app/(protected)/dashboard/features/dashboard-sales/AverageTicketKpiCard'
import { OrdersKpiCard } from '@/app/(protected)/dashboard/features/dashboard-orders/OrdersKpiCard'
import { SummaryKpiCard } from '@/app/(protected)/dashboard/features/dashboard-overview/SummaryKpiCard'
import { errorScreens } from '@/app/components/service-error/errorScreens'

type Outcome = 'fail' | 'recover'
type Width = 'full' | 'phone'

const CARD = 'rounded-2xl border border-[#DCE5F3] bg-white p-5 shadow-[0_8px_22px_rgb(20_48_105_/_0.055)] sm:p-6'

/** Datos de ejemplo solo para que la tarjeta de ventas muestre su bloque de históricas. */
const sampleSales = {
    total: 1530,
    previousTotal: 1200,
    ordersCount: 18,
    trend: 27.5,
    averageTicket: 85,
    packagingFees: 40,
    points: [],
}

/**
 * Cada tarjeta empieza en error. «Reintentar ahora» (o el reintento automático) tarda 2 s; según
 * el modo elegido, la tarjeta sigue fallando o se recupera.
 */
export function CardErrorsPreview() {
    const [outcome, setOutcome] = useState<Outcome>('fail')
    const [width, setWidth] = useState<Width>('full')
    const [recovered, setRecovered] = useState<Record<string, boolean>>({})
    const [screenId, setScreenId] = useState(errorScreens[0]!.id)
    const [round, setRound] = useState(0)

    const retry = (id: string) => () =>
        new Promise<void>((resolve) =>
            window.setTimeout(() => {
                if (outcome === 'recover') setRecovered((current) => ({ ...current, [id]: true }))
                resolve()
            }, 2_000),
        )
    const failing = (id: string) => !recovered[id]
    const reset = () => {
        setRecovered({})
        setRound((current) => current + 1)
    }

    return (
        <main className="min-h-screen bg-[#EEF2F8] px-4 py-6 text-[#12234A] sm:px-8">
            <header className="mx-auto max-w-6xl">
                <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                    Vista previa temporal
                </p>
                <h1 className="mt-1 font-display text-2xl tracking-[-.04em]">
                    Errores por submódulo
                </h1>
                <p className="mt-1 max-w-3xl text-sm text-[#65738A]">
                    Así se ve cada tarjeta cuando sigue fallando después de sus 4 reintentos
                    automáticos. Cada una sigue intentando sola (15 s, 30 s, luego cada minuto);
                    «Reintentar ahora» simula un intento de 2 s.
                </p>
                <div className="mt-5 flex flex-wrap items-center gap-2">
                    <Toggle
                        label="Al reintentar"
                        value={outcome}
                        onChange={setOutcome}
                        options={[
                            ['fail', 'Sigue fallando'],
                            ['recover', 'El servidor vuelve'],
                        ]}
                    />
                    <Toggle
                        label="Ancho"
                        value={width}
                        onChange={setWidth}
                        options={[
                            ['full', 'Escritorio'],
                            ['phone', 'Celular'],
                        ]}
                    />
                    <button
                        type="button"
                        onClick={reset}
                        className="min-h-10 rounded-xl border border-[#D7E1EF] bg-white px-3.5 text-sm font-bold text-[#243556] hover:border-[#B8C8E5]"
                    >
                        Volver a fallar todo
                    </button>
                </div>
            </header>

            <div
                key={round}
                className={`mx-auto mt-8 space-y-10 ${width === 'phone' ? 'max-w-[390px]' : 'max-w-6xl'}`}
            >
                <Module title="Resumen" path="/dashboard">
                    <div className={`grid gap-4 ${width === 'full' ? 'lg:grid-cols-[1.35fr_0.65fr]' : ''}`}>
                        <Slot id="r-sales" failing={failing('r-sales')} label="Ganancias del periodo">
                            <SalesKpiCard isError onRetry={retry('r-sales')} />
                        </Slot>
                        <Slot id="r-ticket" failing={failing('r-ticket')} label="Ticket promedio">
                            <AverageTicketKpiCard isError onRetry={retry('r-ticket')} />
                        </Slot>
                    </div>
                    <Slot id="r-historical" failing={failing('r-historical')} label="Ventas históricas (dentro de la tarjeta de ventas)">
                        <SalesKpiCard
                            data={sampleSales}
                            currency="MXN"
                            historicalIsError
                            onHistoricalRetry={retry('r-historical')}
                        />
                    </Slot>
                    <div className={`grid gap-4 ${width === 'full' ? 'lg:grid-cols-2' : ''}`}>
                        <Slot id="r-feedback" failing={failing('r-feedback')} label="Opiniones de clientes">
                            <section className={CARD}>
                                <h2 className="font-display text-lg">Lo que dicen tus clientes</h2>
                                <DashboardCardError
                                    scene="customers"
                                    title="No pudimos cargar las opiniones"
                                    description="Las demás métricas siguen funcionando."
                                    onRetry={retry('r-feedback')}
                                />
                            </section>
                        </Slot>
                        <Slot id="r-visits" failing={failing('r-visits')} label="Visitas a la tienda">
                            <section className={CARD}>
                                <h2 className="font-display text-lg">Visitas a la tienda</h2>
                                <DashboardCardError
                                    scene="customers"
                                    title="No pudimos cargar las visitas"
                                    description="Esta sección no está disponible por ahora. Las demás métricas siguen funcionando."
                                    onRetry={retry('r-visits')}
                                />
                            </section>
                        </Slot>
                    </div>
                    <Slot id="r-chart" failing={failing('r-chart')} label="Gráfica de ventas">
                        <section className={CARD}>
                            <h2 className="font-display text-lg">Ventas</h2>
                            <DashboardCardError
                                scene="overview"
                                title="Ventas no disponibles"
                                description="No pudimos cargar la gráfica de este periodo."
                                onRetry={retry('r-chart')}
                            />
                        </section>
                    </Slot>
                    <div className={`grid gap-4 ${width === 'full' ? 'lg:grid-cols-2' : ''}`}>
                        <Slot id="r-best" failing={failing('r-best')} label="Productos más vendidos">
                            <div className={CARD}>
                                <DashboardCardError
                                    scene="products"
                                    title="Productos más vendidos no disponibles"
                                    description="No pudimos cargar este análisis."
                                    onRetry={retry('r-best')}
                                />
                            </div>
                        </Slot>
                        <Slot id="r-recent" failing={failing('r-recent')} label="Pedidos recientes">
                            <DashboardCardError
                                scene="orders"
                                title="Pedidos recientes no disponibles"
                                description="No pudimos cargar los pedidos recientes."
                                onRetry={retry('r-recent')}
                            />
                        </Slot>
                    </div>
                    <div className={`grid gap-4 ${width === 'full' ? 'lg:grid-cols-2' : ''}`}>
                        <Slot id="r-kpi" failing={failing('r-kpi')} label="Indicador del resumen">
                            <SummaryKpiCard
                                label="Ganancias"
                                value="$0"
                                helper=""
                                href="/dashboard/sales"
                                icon={Wallet}
                                tone="blue"
                                isError
                                onRetry={retry('r-kpi')}
                            />
                        </Slot>
                    </div>
                </Module>

                <Module title="Ventas" path="/dashboard/sales">
                    <div className={`grid gap-4 ${width === 'full' ? 'xl:grid-cols-4' : ''}`}>
                        <div className={width === 'full' ? 'xl:col-span-2' : ''}>
                            <Slot id="v-sales" failing={failing('v-sales')} label="Ventas">
                                <SalesKpiCard isError onRetry={retry('v-sales')} />
                            </Slot>
                        </div>
                        <Slot id="v-trend" failing={failing('v-trend')} label="Tendencia">
                            <TrendKpiCard isError onRetry={retry('v-trend')} />
                        </Slot>
                        <Slot id="v-ticket" failing={failing('v-ticket')} label="Ticket promedio">
                            <AverageTicketKpiCard isError onRetry={retry('v-ticket')} />
                        </Slot>
                    </div>
                    <Slot id="v-orders" failing={failing('v-orders')} label="Pedidos del periodo">
                        <OrdersKpiCard data={{ total: 0, recent: [] }} compact isError onRetry={retry('v-orders')} />
                    </Slot>
                    <Slot id="v-chart" failing={failing('v-chart')} label="Ventas por periodo">
                        <section className={CARD}>
                            <h2 className="font-display text-lg">Ventas por periodo</h2>
                            <DashboardCardError
                                title="Gráfica de ventas no disponible"
                                scene="overview"
                                description="No pudimos cargar los datos de este periodo."
                                onRetry={retry('v-chart')}
                            />
                        </section>
                    </Slot>
                </Module>

                <Module title="Módulo completo" path="cuando falla todo un módulo">
                    <p className="-mt-2 text-sm text-[#65738A]">
                        Pedidos, Mesas, Inventario, Clientes, Descuentos, Logros, Cuenta… cuando
                        falla la consulta principal. También sigue intentando sola.
                    </p>
                    <div role="group" aria-label="Módulo" className="flex flex-wrap gap-2">
                        {errorScreens.map((item) => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => setScreenId(item.id)}
                                aria-pressed={item.id === screenId}
                                className={`min-h-9 rounded-xl border px-3 text-sm font-bold transition ${
                                    item.id === screenId
                                        ? 'border-[#1E40AF] bg-[#1E40AF] text-white'
                                        : 'border-[#D7E1EF] bg-white text-[#243556] hover:border-[#B8C8E5]'
                                }`}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                    <Slot id={`m-${screenId}`} failing={failing(`m-${screenId}`)} label="Módulo">
                        <DashboardErrorState
                            key={screenId}
                            screen={screenId}
                            onRetry={retry(`m-${screenId}`)}
                        />
                    </Slot>
                </Module>
            </div>
        </main>
    )
}

function Module({ title, path, children }: { title: string; path: string; children: ReactNode }) {
    return (
        <section className="space-y-4">
            <div className="flex items-baseline gap-3 border-b border-[#D7E1EF] pb-2">
                <h2 className="font-display text-xl tracking-[-.03em]">{title}</h2>
                <span className="text-xs font-semibold text-[#8996A9]">{path}</span>
            </div>
            {children}
        </section>
    )
}

function Slot({
    id,
    failing,
    label,
    children,
}: {
    id: string
    failing: boolean
    label: string
    children: ReactNode
}) {
    return (
        <div data-preview={id} className="min-w-0">
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[.12em] text-[#8996A9]">
                {label}
            </p>
            {failing ? (
                children
            ) : (
                <div className={`${CARD} flex items-center gap-2 text-sm font-semibold text-[#23814C]`}>
                    <CheckCircle2 className="size-4" aria-hidden="true" />
                    Se recuperó: aquí aparecen los datos de la tarjeta.
                </div>
            )}
        </div>
    )
}

function Toggle<T extends string>({
    label,
    value,
    onChange,
    options,
}: {
    label: string
    value: T
    onChange: (value: T) => void
    options: [T, string][]
}) {
    return (
        <div role="group" aria-label={label} className="flex items-center gap-1 rounded-xl border border-[#D7E1EF] bg-white p-1">
            <span className="px-2 text-xs font-semibold text-[#65738A]">{label}</span>
            {options.map(([key, text]) => (
                <button
                    key={key}
                    type="button"
                    onClick={() => onChange(key)}
                    aria-pressed={value === key}
                    className={`min-h-8 rounded-lg px-3 text-sm font-bold transition ${
                        value === key ? 'bg-[#1E40AF] text-white' : 'text-[#243556] hover:bg-[#F5F8FC]'
                    }`}
                >
                    {text}
                </button>
            ))}
        </div>
    )
}
