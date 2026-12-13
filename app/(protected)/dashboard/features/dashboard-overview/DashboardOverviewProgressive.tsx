'use client'

import { lazy, Suspense, useEffect, useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { useDateRangeFilter } from '../dashboard-filters/useDateRangeFilter'
import { DateRangeFilter } from '../dashboard-filters/DateRangeFilter'
import { useSalesData } from '../dashboard-sales/useSalesData'
import { useHistoricalSalesData } from '../dashboard-sales/useHistoricalSalesData'
import { SalesKpiCard } from '../dashboard-sales/SalesKpiCard'
import { AverageTicketKpiCard } from '../dashboard-sales/AverageTicketKpiCard'
import { useAverageTicketData } from '../dashboard-sales/useAverageTicketData'
import { useSeedServerKpis } from './useSeedServerKpis'
import { CustomerFeedbackCard } from '../customer-feedback/CustomerFeedbackCard'
import { MenuVisitsCard } from './MenuVisitsCard'
import { NextAchievementStrip } from '../achievements/NextAchievementStrip'
import { DeferredDashboardModule, DeferredDashboardCardFallback } from './DeferredDashboardModule'
import type { DateRange, SalesPeriod } from '../dashboard-data/dashboardData.types'
import type { OverviewInitialData } from './getOverviewInitialData'
import { SetupProgressCard } from '../setup/SetupProgressCard'
import { DashboardErrorState } from '../../components/DashboardErrorState'
import { isFailing } from '@/src/lib/retry/queryFailure'

const LazyTrendModule = lazy(() => import('./OverviewTrendModule'))
const LazyBestSellersModule = lazy(() => import('./OverviewBestSellersModule'))
const LazyRecentOrdersModule = lazy(() => import('./OverviewRecentOrdersModule'))

// The dashboard uses the default display currency and should not fetch
// editable business settings until the settings UI is opened.
const currency = 'MXN'

export function DashboardOverviewProgressive({
    todayIso,
    initialData,
}: {
    todayIso: string
    /** Promesa iniciada en el servidor con los datos de "Hoy" (ver getOverviewInitialData). */
    initialData?: Promise<OverviewInitialData>
}) {
    const { range, setRange } = useDateRangeFilter()
    const [secondaryPriorityEnabled, setSecondaryPriorityEnabled] = useState(false)
    useEffect(() => {
        // Let priority-one queries register first; do not wait for them to finish.
        const timer = window.setTimeout(() => setSecondaryPriorityEnabled(true), 0)
        return () => window.clearTimeout(timer)
    }, [])
    return (
        <main className="mx-auto max-w-[1440px] space-y-7 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
            <header className="flex flex-col justify-between gap-5 border-b border-[#DCE5F3] pb-6 sm:flex-row sm:items-end">
                <div>
                    <div className="flex items-center gap-2 text-sm font-medium text-[#65738A]">
                        <CalendarDays className="size-4 text-[#2451C5]" aria-hidden="true" />
                        <time dateTime={todayIso}>{formatToday(todayIso)}</time>
                    </div>
                    <h1 className="mt-2 font-display text-4xl tracking-[-.06em] text-[#12234A] sm:text-5xl">
                        Ganancias
                    </h1>
                    <p className="mt-2 text-sm text-[#65738A]">
                        Revisa tus ventas y la actividad de tu negocio.
                    </p>
                </div>
                <DateRangeFilter value={range} onChange={setRange} label="Periodo del dashboard" />
            </header>

            {/* Mientras falten pasos para vender, lo primero es seguir configurando. */}
            <SetupProgressCard />

            {/* El encabezado y el filtro se pintan de inmediato; las tarjetas llegan por
                streaming en cuanto el servidor obtiene los datos, sin esperar al JS. */}
            <Suspense fallback={<KpiSectionFallback />}>
                <OverviewKpiSection range={range} initialData={initialData} />
            </Suspense>

            <NextAchievementStrip />

            <section
                className="grid min-w-0 gap-4 lg:grid-cols-2"
                aria-label="Opiniones de clientes y visitas"
            >
                <CustomerFeedbackCard period={range} enabled={secondaryPriorityEnabled} />
                <MenuVisitsCard period={range} enabled={secondaryPriorityEnabled} />
            </section>

            <DeferredDashboardModule
                fallback={<DeferredDashboardCardFallback className="min-h-[390px]" />}
            >
                <LazyTrendModule period={range as SalesPeriod} currency={currency} />
            </DeferredDashboardModule>

            <DeferredDashboardModule fallback={<DeferredDashboardCardFallback />}>
                <LazyBestSellersModule />
            </DeferredDashboardModule>

            <DeferredDashboardModule
                fallback={<DeferredDashboardCardFallback className="min-h-[300px]" />}
            >
                <LazyRecentOrdersModule />
            </DeferredDashboardModule>
        </main>
    )
}

function OverviewKpiSection({
    range,
    initialData,
}: {
    range: DateRange
    initialData?: Promise<OverviewInitialData>
}) {
    useSeedServerKpis(range, initialData)
    const sales = useSalesData(range)
    const historicalSales = useHistoricalSalesData()
    const averageTicket = useAverageTicketData(range)
    // Datos del periodo anterior mientras llega el nuevo (ver keepPreviousInScope).
    // Una tarjeta en error se muestra como error, no como periodo anterior atenuado.
    const showingPreviousPeriod = [sales, averageTicket].some(
        (query) => query.isPlaceholderData && !isFailing(query),
    )

    // Sin ventas ni ticket no hay resumen que mostrar: una escena en lugar de dos errores.
    if (isFailing(sales) && isFailing(averageTicket)) {
        return (
            <DashboardErrorState
                screen="overview"
                onRetry={() => Promise.all([sales.refetch(), averageTicket.refetch()])}
            />
        )
    }

    return (
        <section
            className={`grid gap-4 transition-opacity duration-200 lg:grid-cols-[1.35fr_0.65fr] ${showingPreviousPeriod ? 'opacity-60' : ''}`}
            aria-label="Resumen del negocio"
            aria-busy={showingPreviousPeriod}
        >
            <SalesKpiCard
                data={sales.data}
                currency={currency}
                isLoading={sales.isLoading}
                isError={isFailing(sales)}
                onRetry={() => sales.refetch()}
                historicalData={historicalSales.data}
                historicalIsLoading={historicalSales.isLoading}
                historicalIsError={isFailing(historicalSales)}
                historicalIsRetrying={historicalSales.isFetching}
                onHistoricalRetry={() => historicalSales.refetch()}
            />
            <AverageTicketKpiCard
                data={averageTicket.data?.data}
                currency={averageTicket.data?.data.currency || currency}
                isLoading={averageTicket.isLoading}
                isError={isFailing(averageTicket)}
                onRetry={() => averageTicket.refetch()}
            />
        </section>
    )
}

function KpiSectionFallback() {
    return (
        <section
            className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]"
            aria-label="Resumen del negocio"
            aria-busy="true"
        >
            <SalesKpiCard isLoading historicalIsLoading />
            <AverageTicketKpiCard isLoading />
        </section>
    )
}

function formatToday(todayIso: string) {
    return new Intl.DateTimeFormat('es-MX', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'America/Mazatlan',
    }).format(new Date(todayIso))
}
