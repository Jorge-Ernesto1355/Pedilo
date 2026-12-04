'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { DashboardErrorState } from '../../components/DashboardErrorState'
import { AchievementSeal } from './AchievementSeal'
import { AchievementDialog, type SelectedAchievement } from './AchievementDialog'
import {
    formatAmount,
    formatPeriodDate,
    formatRecordValue,
    formatRemaining,
    formatSealLabel,
    formatUnlockDate,
    sealFor,
} from './achievementFormat'
import type {
    AchievementsResponse,
    AchievementTrack,
    BusinessRecord,
    NextAchievement,
} from './achievementsApi'
import { ProgressBar } from './ProgressBar'
import { useAchievements } from './useAchievements'
import { AchievementsSkeleton } from './AchievementsSkeleton'

export function AchievementsPage() {
    const achievements = useAchievements()
    const [selected, setSelected] = useState<SelectedAchievement | null>(null)

    if (achievements.isLoading) return <AchievementsSkeleton />
    if (achievements.isError || !achievements.data) {
        return (
            <main className="mx-auto max-w-[1200px] px-5 py-10 sm:px-8 lg:py-14">
                <DashboardErrorState
                    title="No pudimos abrir tu libreta"
                    description="Tus logros están guardados; solo no logramos consultarlos ahora. Inténtalo de nuevo."
                    onRetry={() => void achievements.refetch()}
                />
            </main>
        )
    }

    const data = achievements.data
    const trackByKey = new Map(data.tracks.map((track) => [track.key, track]))
    const open = (next: NextAchievement) => {
        const track = trackByKey.get(next.track)
        if (track) setSelected({ achievement: next, track, isNext: true })
    }

    return (
        <main className="mx-auto max-w-[1440px] space-y-7 px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
            <header className="flex flex-col justify-between gap-5 border-b border-[#DCE5F3] pb-6 sm:flex-row sm:items-end">
                <div>
                    <p className="text-sm font-medium text-[#65738A]">Tu libreta de sellos</p>
                    <h1 className="mt-2 font-display text-4xl tracking-[-.06em] text-[#12234A] sm:text-5xl">
                        Logros
                    </h1>
                    <p className="mt-2 max-w-xl text-sm leading-6 text-[#65738A]">
                        Cada meta que tu negocio ya cruzó, con la fecha en que pasó. Los sellos
                        ganados se quedan aunque después se cancele un pedido.
                    </p>
                </div>
                <p className="flex items-baseline gap-2 text-[#65738A]">
                    <span className="font-display text-4xl tabular-nums tracking-[-.05em] text-[#12234A]">
                        {data.summary.unlocked}
                    </span>
                    <span className="text-sm font-semibold">de {data.summary.total} sellos</span>
                </p>
            </header>

            <section className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]" aria-label="Lo que sigue">
                <NextPanel data={data} onOpen={open} />
                <div className="overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_8px_22px_rgb(20_48_105_/_0.055)]">
                    <StreakPanel data={data} />
                    <RecordsPanel records={data.records} />
                </div>
            </section>

            <section
                aria-label="Escaleras de logros"
                className="overflow-hidden rounded-2xl border border-[#DCE5F3] bg-white shadow-[0_8px_22px_rgb(20_48_105_/_0.055)]"
            >
                {data.tracks.map((track) => (
                    <TrackRow
                        key={track.key}
                        track={track}
                        timezone={data.timezone}
                        onOpen={(achievement, isNext) =>
                            setSelected({ achievement, track, isNext })
                        }
                    />
                ))}
            </section>

            <AchievementDialog
                selected={selected}
                businessName={data.businessName}
                timezone={data.timezone}
                onClose={() => setSelected(null)}
            />
        </main>
    )
}

function NextPanel({
    data,
    onOpen,
}: {
    data: AchievementsResponse
    onOpen: (next: NextAchievement) => void
}) {
    const [first, ...rest] = data.next
    const ordersTrack = data.tracks.find((track) => track.key === 'orders')
    const noOrdersYet = (ordersTrack?.current ?? 0) === 0

    return (
        <div className="rounded-2xl border border-[#DCE5F3] bg-white p-5 shadow-[0_8px_22px_rgb(20_48_105_/_0.055)] sm:p-6">
            <h2 className="text-sm font-semibold text-[#65738A]">Lo que sigue</h2>
            {first ? (
                <button
                    type="button"
                    onClick={() => onOpen(first)}
                    className="group mt-4 grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-4 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5] focus-visible:ring-offset-4 sm:gap-x-5"
                >
                    {/* En el celular el sello va junto al título; desde sm ocupa toda la altura. */}
                    <AchievementSeal
                        {...sealFor(first, first.unit, true)}
                        size={112}
                        className="size-[76px] shrink-0 sm:row-span-2 sm:size-28"
                    />
                    <div className="min-w-0">
                        <p className="font-display text-2xl tracking-[-.04em] text-[#12234A] group-hover:text-[#1E40AF] sm:text-[1.75rem]">
                            {first.title}
                        </p>
                        <p className="mt-1 hidden text-sm leading-6 text-[#4A5878] sm:block">
                            {first.description}
                        </p>
                    </div>
                    <div className="col-span-2 min-w-0 sm:col-span-1 sm:col-start-2">
                        <p className="text-sm leading-6 text-[#4A5878] sm:hidden">
                            {first.description}
                        </p>
                        <ProgressBar
                            value={first.progress.current / first.progress.target}
                            label={`Avance hacia ${first.title}`}
                            className="mt-3 sm:mt-0"
                        />
                        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                            <span className="font-semibold text-[#12234A]">
                                {formatRemaining(
                                    first.progress.current,
                                    first.progress.target,
                                    first.unit,
                                )}
                            </span>
                            <span className="tabular-nums text-[#65738A]">
                                {formatAmount(
                                    first.progress.current,
                                    first.unit?.kind === 'money' ? first.unit : null,
                                )}{' '}
                                de {formatAmount(first.progress.target, first.unit)}
                            </span>
                        </div>
                    </div>
                </button>
            ) : (
                <p className="mt-4 font-display text-2xl tracking-[-.04em] text-[#12234A]">
                    Llenaste la libreta. No queda ninguna meta pendiente.
                </p>
            )}

            {noOrdersYet && (
                <p className="mt-5 rounded-xl bg-[#F5F8FC] px-4 py-3 text-sm leading-6 text-[#4A5878]">
                    Tu primer sello llega con tu primer pedido.{' '}
                    <Link
                        href="/create-menu"
                        prefetch={false}
                        className="font-semibold text-[#2451C5] underline-offset-4 hover:underline"
                    >
                        Comparte tu menú
                    </Link>{' '}
                    en WhatsApp para empezar.
                </p>
            )}

            {rest.length > 0 && (
                <ul className="mt-6 divide-y divide-[#E8EEF6] border-t border-[#E8EEF6]">
                    {rest.map((next) => (
                        <li key={next.key}>
                            <button
                                type="button"
                                onClick={() => onOpen(next)}
                                className="group flex w-full items-center gap-3 py-3.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]"
                            >
                                <AchievementSeal
                                    {...sealFor(next, next.unit, true)}
                                    size={48}
                                    className="shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-bold text-[#12234A] group-hover:text-[#1E40AF]">
                                        {next.title}
                                    </p>
                                    <p className="truncate text-sm text-[#65738A]">
                                        {formatRemaining(
                                            next.progress.current,
                                            next.progress.target,
                                            next.unit,
                                        )}
                                    </p>
                                </div>
                                <ProgressBar
                                    value={next.progress.current / next.progress.target}
                                    label={`Avance hacia ${next.title}`}
                                    className="hidden w-28 shrink-0 sm:block"
                                />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

function StreakPanel({ data }: { data: AchievementsResponse }) {
    const { current, longest, activeThisWeek } = data.streak
    const streakTrack = data.tracks.find((track) => track.key === 'streak')
    const goal = streakTrack?.achievements.find((achievement) => achievement.threshold > current)
    const target = goal?.threshold ?? null

    const status = activeThisWeek
        ? 'Esta semana ya cuenta.'
        : current > 0
          ? 'Recibe un pedido antes del domingo y la racha sigue.'
          : 'Recibe un pedido esta semana para empezar una racha.'

    return (
        <div className="p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-[#65738A]">Constancia</h2>
            <p className="mt-3 flex items-baseline gap-2">
                <span className="font-display text-5xl tabular-nums tracking-[-.05em] text-[#12234A]">
                    {current}
                </span>
                <span className="text-sm font-semibold text-[#243556]">
                    {current === 1 ? 'semana seguida' : 'semanas seguidas'}
                </span>
            </p>
            <p className="mt-1 text-sm text-[#4A5878]">{status}</p>
            {target !== null && (
                <div className="mt-4">
                    {target <= 12 ? (
                        <ol className="flex gap-1.5" aria-label={`${current} de ${target} semanas`}>
                            {Array.from({ length: target }, (_, index) => (
                                <li
                                    key={index}
                                    className={`h-3 flex-1 rounded-[4px] ${index < current ? 'bg-[#2451C5]' : 'border border-dashed border-[#C9D7EA] bg-white'}`}
                                />
                            ))}
                        </ol>
                    ) : (
                        <ProgressBar
                            value={current / target}
                            label={`${current} de ${target} semanas`}
                        />
                    )}
                    <p className="mt-2 text-xs text-[#65738A]">
                        Meta: {target} semanas{goal ? ` para «${goal.title}»` : ''}
                    </p>
                </div>
            )}
            {longest > current && (
                <p className="mt-3 text-xs text-[#8996A9]">
                    Tu racha más larga: <span className="font-mono">{longest}</span> semanas
                </p>
            )}
        </div>
    )
}

const RECORD_LABELS: Record<BusinessRecord['key'], string> = {
    bestDaySales: 'Tu mejor día',
    bestDayOrders: 'Día con más pedidos',
    bestWeekSales: 'Tu mejor semana',
}

function RecordsPanel({ records }: { records: BusinessRecord[] }) {
    return (
        <div className="border-t border-[#E8EEF6] p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-[#65738A]">Tus récords</h2>
            {records.length === 0 ? (
                <p className="mt-3 text-sm leading-6 text-[#4A5878]">
                    Con tus primeros pedidos aparecen aquí tu mejor día y tu mejor semana.
                </p>
            ) : (
                <ul className="mt-2 divide-y divide-[#E8EEF6]">
                    {records.map((record) => (
                        <li
                            key={record.key}
                            className="flex items-start justify-between gap-4 py-3"
                        >
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-[#243556]">
                                    {RECORD_LABELS[record.key]}
                                </p>
                                <p className="mt-0.5 text-xs text-[#8996A9]">
                                    {record.isCurrent
                                        ? record.key === 'bestWeekSales'
                                            ? 'Esta semana'
                                            : 'Hoy'
                                        : formatPeriodDate(
                                              record.period,
                                              record.key === 'bestWeekSales' ? 'week' : 'day',
                                          )}
                                </p>
                            </div>
                            <div className="shrink-0 text-right">
                                <p className="text-sm font-bold tabular-nums text-[#12234A]">
                                    {formatRecordValue(record.key, record.value)}
                                </p>
                                {record.isCurrent && record.previous && (
                                    <p className="mt-0.5 text-xs font-semibold text-[#1E40AF]">
                                        Nuevo récord · antes{' '}
                                        {formatRecordValue(record.key, record.previous.value)}
                                    </p>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

function TrackRow({
    track,
    timezone,
    onOpen,
}: {
    track: AchievementTrack
    timezone: string
    onOpen: (achievement: AchievementTrack['achievements'][number], isNext: boolean) => void
}) {
    const railRef = useRef<HTMLOListElement>(null)
    const nextRef = useRef<HTMLLIElement>(null)
    const isLadder = track.key !== 'moments'
    const nextIndex = isLadder
        ? track.achievements.findIndex((achievement) => !achievement.unlockedAt)
        : -1
    const earned = track.achievements.filter((achievement) => achievement.unlockedAt).length

    // En el celular la escalera se desliza de lado: arranca con el último sello ganado a la
    // izquierda y el siguiente a la vista, siempre alineada al inicio de un sello.
    useEffect(() => {
        const rail = railRef.current
        const next = nextRef.current
        if (!rail || !next || rail.scrollWidth <= rail.clientWidth) return
        const anchor = (next.previousElementSibling as HTMLElement | null) ?? next
        const padding = parseFloat(getComputedStyle(rail).paddingLeft) || 0
        rail.scrollLeft +=
            anchor.getBoundingClientRect().left - rail.getBoundingClientRect().left - padding
    }, [nextIndex])

    return (
        <div className="grid gap-4 border-t border-[#E8EEF6] px-5 py-6 first:border-t-0 sm:px-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8">
            <div>
                <h3 className="font-display text-lg tracking-[-.03em] text-[#12234A]">
                    {track.title}
                </h3>
                <p className="mt-1 text-sm leading-6 text-[#65738A]">{track.description}</p>
                <p className="mt-2 text-xs text-[#8996A9]">
                    {track.current !== null && track.unit && (
                        <>
                            <span className="font-mono text-[#243556]">
                                {formatAmount(track.current, track.unit)}
                            </span>
                            {' · '}
                        </>
                    )}
                    {earned} de {track.achievements.length} sellos
                </p>
            </div>
            <ol
                ref={railRef}
                className="-mx-5 flex snap-x overflow-x-auto px-5 pb-1 [scrollbar-width:thin] sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0"
                aria-label={`Sellos de ${track.title}`}
            >
                {track.achievements.map((achievement, index) => {
                    const isNext = index === nextIndex
                    const seal = sealFor(achievement, track.unit, isNext)
                    const previousEarned =
                        index > 0 && Boolean(track.achievements[index - 1]?.unlockedAt)
                    return (
                        <li
                            key={achievement.key}
                            ref={isNext ? nextRef : undefined}
                            className="relative w-[6.75rem] shrink-0 snap-start lg:w-24"
                        >
                            {isLadder && index > 0 && (
                                <span
                                    aria-hidden="true"
                                    className={`absolute left-0 right-1/2 top-[39px] h-0.5 ${achievement.unlockedAt && previousEarned ? 'bg-[#2451C5]' : 'bg-[#DCE5F3]'}`}
                                />
                            )}
                            {isLadder && index < track.achievements.length - 1 && (
                                <span
                                    aria-hidden="true"
                                    className={`absolute left-1/2 right-0 top-[39px] h-0.5 ${achievement.unlockedAt && track.achievements[index + 1]?.unlockedAt ? 'bg-[#2451C5]' : 'bg-[#DCE5F3]'}`}
                                />
                            )}
                            <button
                                type="button"
                                onClick={() => onOpen(achievement, isNext)}
                                className="group relative flex w-full flex-col items-center rounded-xl px-1 pb-1 pt-0.5 text-center outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]"
                                aria-label={`${achievement.title}. ${
                                    achievement.unlockedAt
                                        ? `Ganado el ${formatUnlockDate(achievement.unlockedAt, timezone, 'long')}`
                                        : achievement.progress
                                          ? formatRemaining(
                                                achievement.progress.current,
                                                achievement.progress.target,
                                                track.unit,
                                            )
                                          : 'Pendiente'
                                }`}
                            >
                                <span className="rounded-full bg-white p-0.5">
                                    <AchievementSeal
                                        {...seal}
                                        size={72}
                                        className="transition-transform duration-200 group-hover:scale-105"
                                    />
                                </span>
                                <span
                                    className={`mt-2 line-clamp-2 text-[0.8125rem] font-semibold leading-[1.15rem] ${achievement.unlockedAt || isNext ? 'text-[#12234A]' : 'text-[#8996A9]'}`}
                                >
                                    {achievement.title}
                                </span>
                                <span className="mt-1 font-mono text-[0.6875rem] text-[#8996A9]">
                                    {achievement.unlockedAt
                                        ? formatUnlockDate(achievement.unlockedAt, timezone)
                                        : isNext && achievement.progress
                                          ? `${formatSealLabel(achievement.progress.current, track.unit?.kind)} / ${seal.label}`
                                          : ' '}
                                </span>
                            </button>
                        </li>
                    )
                })}
            </ol>
        </div>
    )
}
