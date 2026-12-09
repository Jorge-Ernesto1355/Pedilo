'use client'

import { lazy, Suspense } from 'react'
import {
    Minus,
    Store,
    TrendingDown,
    TrendingUp,
    UsersRound,
} from 'lucide-react'
import { DashboardCardError } from '../../components/DashboardCardError'
import { useStoreVisitsStats } from './useStoreVisitsStats'
import { formatCount } from './menuVisitsFormat'
import type { StoreVisitsPeriod, StoreVisitsStats } from './storeVisitsStats'
import { isFailing } from '@/src/lib/retry/queryFailure'

// recharts (~110 KB gzip) no forma parte del JS inicial del resumen: la gráfica se
// descarga aparte y mientras tanto se reserva su mismo alto para no mover el layout.
const LazyMenuVisitsChart = lazy(() => import('./MenuVisitsChart'))

function ChartPlaceholder() {
    return (
        <div className="h-full w-full animate-pulse rounded-lg bg-[#F3F6FA]" aria-hidden="true" />
    )
}

export function MenuVisitsCard({
    period = 'today',
    enabled = true,
}: {
    period?: StoreVisitsPeriod
    enabled?: boolean
}) {
    const visitsQuery = useStoreVisitsStats(period, enabled)
    const stats = visitsQuery.data?.data

    return (
        <section
            className="min-w-0 rounded-2xl border border-[#DCE5F3] bg-white p-4 shadow-[0_8px_22px_rgb(20_48_105_/_0.055)] sm:p-5"
            aria-labelledby="menu-visits-title"
        >
            <header className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#EEF8F2] text-[#34714B]">
                    <Store className="size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[#477A5E]">
                        Tráfico del menú
                    </p>
                    <h2
                        id="menu-visits-title"
                        className="mt-0.5 truncate font-display text-base tracking-[-.03em] text-[#12234A] sm:text-lg"
                    >
                        Visitas a la tienda
                    </h2>
                </div>
            </header>

            {isFailing(visitsQuery) ? (
                <ErrorState onRetry={() => visitsQuery.refetch()} />
            ) : visitsQuery.isPending ? (
                <LoadingState />
            ) : stats ? (
                <StatsContent stats={stats} />
            ) : (
                <div className="mt-4 rounded-xl border border-dashed border-[#DCE5F3] bg-[#FBFCFE] p-5 text-center text-sm text-[#65738A]">
                    No hay estadísticas disponibles para este periodo.
                </div>
            )}
        </section>
    )
}

function LoadingState() {
    return (
        <div
            className="mt-4 space-y-4"
            aria-live="polite"
            aria-label="Cargando visitas a la tienda"
        >
            <div className="grid grid-cols-2 gap-2.5">
                <div className="h-24 animate-pulse rounded-xl bg-[#F3F6FA]" />
                <div className="h-24 animate-pulse rounded-xl bg-[#F3F6FA]" />
            </div>
            <div className="h-[190px] animate-pulse rounded-xl bg-[#F3F6FA]" />
            <span className="sr-only">Cargando visitas…</span>
        </div>
    )
}

function ErrorState({ onRetry }: { onRetry: () => unknown }) {
    return (
        <DashboardCardError
            scene="customers"
            title="No pudimos cargar las visitas"
            description="Esta sección no está disponible por ahora. Las demás métricas siguen funcionando."
            onRetry={onRetry}
        />
    )
}

function StatsContent({ stats }: { stats: StoreVisitsStats }) {
    const comparison = stats.comparison
    const hasComparison = comparison.has_previous_data && comparison.percentage_change !== null
    const isDown = comparison.direction === 'down'
    const isUp = comparison.direction === 'up'
    const ComparisonIcon = isDown
        ? TrendingDown
        : comparison.direction === 'flat'
          ? Minus
          : TrendingUp
    const comparisonColor = !hasComparison
        ? 'text-[#7A879A]'
        : isDown
          ? 'text-[#B54747]'
          : isUp
            ? 'text-[#23814C]'
            : 'text-[#65738A]'
    const noVisits =
        stats.total_visits === 0 && stats.series.current.every((interval) => interval.visits === 0)
    const chartUnit = stats.series.granularity === 'hour' ? 'hora' : 'día'

    return (
        <div className="mt-4">
            <div className="grid grid-cols-2 gap-2.5">
                <article className="min-w-0 rounded-xl border border-[#DCE5F3] bg-[#FBFCFE] p-3 sm:p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#65738A]">
                        <Store className="size-3.5 shrink-0 text-[#34714B]" aria-hidden="true" />
                        <span>Visitas a la tienda</span>
                    </div>
                    <p className="mt-1 font-display text-2xl tracking-[-.05em] text-[#12234A]">
                        {formatCount(stats.total_visits)}
                    </p>
                    <div
                        className={`mt-0.5 flex min-h-5 items-center gap-1 text-[10px] font-semibold leading-4 ${comparisonColor}`}
                    >
                        {!hasComparison ? (
                            <span>Sin datos suficientes para comparar</span>
                        ) : (
                            <>
                                <ComparisonIcon className="size-3.5" aria-hidden="true" />
                                <span>
                                    {formatPercentage(comparison.percentage_change!)} vs. periodo
                                    anterior
                                </span>
                            </>
                        )}
                    </div>
                </article>
                <article className="min-w-0 rounded-xl border border-[#DCE5F3] bg-[#FBFCFE] p-3 sm:p-3.5">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[#65738A]">
                        <UsersRound
                            className="size-3.5 shrink-0 text-[#2451C5]"
                            aria-hidden="true"
                        />
                        <span>Visitantes únicos estimados</span>
                    </div>
                    <p className="mt-1 font-display text-2xl tracking-[-.05em] text-[#12234A]">
                        {formatCount(stats.unique_visitors_estimated)}
                    </p>
                    <p className="mt-0.5 text-[10px] leading-4 text-[#7A879A]">
                        Estimación anónima
                    </p>
                </article>
            </div>

            <div className="mt-4 rounded-xl border border-[#E7ECF4] bg-white p-3 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                    <div>
                        <h3 className="text-xs font-semibold text-[#243556]">
                            Visitas por {chartUnit}
                        </h3>
                        <p className="mt-0.5 text-[10px] text-[#7A879A]">
                            Zona horaria: {stats.meta.timezone}
                        </p>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] font-medium text-[#65738A]">
                        <span className="inline-flex items-center gap-1.5">
                            <i className="size-2 rounded-full bg-[#34714B]" aria-hidden="true" />
                            Este periodo
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                            <i className="size-2 rounded-full bg-[#AAB5C6]" aria-hidden="true" />
                            Periodo anterior
                        </span>
                    </div>
                </div>
                {noVisits ? (
                    <div className="grid h-[170px] place-items-center text-center">
                        <div>
                            <p className="text-sm font-medium text-[#53627A]">Aún no hay visitas</p>
                            <p className="mt-1 text-xs text-[#8792A3]">
                                El resumen aparecerá aquí cuando alguien visite tu tienda.
                            </p>
                        </div>
                    </div>
                ) : (
                    <div
                        className="mt-3 h-[170px] w-full"
                        role="img"
                        aria-label={`Gráfica de visitas por ${chartUnit} comparadas con el periodo anterior`}
                    >
                        <Suspense fallback={<ChartPlaceholder />}>
                            <LazyMenuVisitsChart
                                current={stats.series.current}
                                previous={stats.series.previous}
                                granularity={stats.series.granularity}
                            />
                        </Suspense>
                    </div>
                )}
            </div>
            <p className="mt-2 text-[10px] leading-4 text-[#7A879A]">
                Las visitas no equivalen a pedidos. Los visitantes únicos son estimaciones.
            </p>
        </div>
    )
}

function formatPercentage(value: number) {
    return `${new Intl.NumberFormat('es-MX', {
        maximumFractionDigits: 1,
        signDisplay: 'always',
    }).format(value)}%`
}
