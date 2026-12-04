'use client'

import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { AchievementSeal } from './AchievementSeal'
import { formatAmount, formatRecordValue, formatRemaining, sealFor } from './achievementFormat'
import type { BusinessRecord } from './achievementsApi'
import { ProgressBar } from './ProgressBar'
import { useAchievements } from './useAchievements'

const RECORD_COPY: Record<BusinessRecord['key'], string> = {
    bestDaySales: 'Hoy es tu mejor día de ventas',
    bestDayOrders: 'Hoy es tu día con más pedidos',
    bestWeekSales: 'Esta es tu mejor semana de ventas',
}

/** Franja de Resumen: la meta más cercana, la racha y la entrada a la libreta de logros. */
export function NextAchievementStrip({ enabled = true }: { enabled?: boolean }) {
    const achievements = useAchievements({ enabled })

    if (achievements.isLoading || (!achievements.data && !achievements.isError)) {
        return (
            <div
                aria-hidden="true"
                className="h-[132px] animate-pulse rounded-2xl border border-[#DCE5F3] bg-white sm:h-[108px]"
            />
        )
    }
    // Los logros acompañan al resumen; si fallan, el resto del panel sigue igual.
    if (!achievements.data) return null

    const data = achievements.data
    const next = data.next[0]
    const freshRecord = data.records.find((record) => record.isCurrent && record.previous)

    return (
        <Link
            href="/dashboard/achievements"
            className="group block overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_8px_22px_rgb(20_48_105_/_0.055)] outline-none transition-colors hover:border-[#B8C8E1] focus-visible:ring-2 focus-visible:ring-[#2451C5] focus-visible:ring-offset-2"
            aria-label={
                next
                    ? `Próximo logro: ${next.title}. ${formatRemaining(next.progress.current, next.progress.target, next.unit)}. Ver mis logros`
                    : 'Ver mis logros'
            }
        >
            <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:p-6">
                <div className="flex min-w-0 items-center gap-4">
                    {next && (
                        <AchievementSeal
                            {...sealFor(next, next.unit, true)}
                            size={68}
                            className="shrink-0"
                        />
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#65738A]">Próximo logro</p>
                        <p className="mt-0.5 truncate font-display text-xl tracking-[-.035em] text-[#12234A] group-hover:text-[#1E40AF]">
                            {next ? next.title : 'Llenaste tu libreta'}
                        </p>
                        {next && (
                            <>
                                <ProgressBar
                                    value={next.progress.current / next.progress.target}
                                    label={`Avance hacia ${next.title}`}
                                    className="mt-2.5 max-w-md"
                                />
                                <p className="mt-1.5 text-sm text-[#4A5878]">
                                    {formatRemaining(
                                        next.progress.current,
                                        next.progress.target,
                                        next.unit,
                                    )}
                                    <span className="hidden text-[#8996A9] sm:inline">
                                        {' · '}
                                        {formatAmount(
                                            next.progress.current,
                                            next.unit?.kind === 'money' ? next.unit : null,
                                        )}{' '}
                                        de {formatAmount(next.progress.target, next.unit)}
                                    </span>
                                </p>
                            </>
                        )}
                    </div>
                </div>
                <div className="flex items-center justify-between gap-6 border-t border-[#E8EEF6] pt-4 sm:justify-end sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
                    <div>
                        <p className="text-xs font-semibold text-[#65738A]">Constancia</p>
                        <p className="mt-0.5 text-sm font-bold text-[#12234A]">
                            <span className="tabular-nums">{data.streak.current}</span>{' '}
                            {data.streak.current === 1 ? 'semana seguida' : 'semanas seguidas'}
                        </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-[#2451C5] group-hover:text-[#1E40AF]">
                        <span className="tabular-nums">
                            {data.summary.unlocked} de {data.summary.total}
                        </span>{' '}
                        sellos
                        <ChevronRight className="size-4" aria-hidden="true" />
                    </span>
                </div>
            </div>
            {freshRecord?.previous && (
                <p className="border-t border-[#DCE5F3] bg-[#F5F8FC] px-5 py-2.5 text-sm text-[#243556] sm:px-6">
                    <span className="font-semibold text-[#1E40AF]">Nuevo récord.</span>{' '}
                    {RECORD_COPY[freshRecord.key]}:{' '}
                    <span className="font-semibold tabular-nums">
                        {formatRecordValue(freshRecord.key, freshRecord.value)}
                    </span>
                    <span className="text-[#65738A]">
                        {' '}
                        (antes {formatRecordValue(freshRecord.key, freshRecord.previous.value)})
                    </span>
                </p>
            )}
        </Link>
    )
}
