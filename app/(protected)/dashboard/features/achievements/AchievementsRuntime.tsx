'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { X } from 'lucide-react'
import posthog from 'posthog-js'
import { Modal } from '@/app/components/ui/Modal'
import { AchievementSeal } from './AchievementSeal'
import { formatUnlockDate, sealFor } from './achievementFormat'
import { ShareAchievementButton } from './ShareAchievementButton'
import {
    unlockedAchievements,
    useAchievements,
    useMarkAchievementsSeen,
    type UnlockedAchievement,
} from './useAchievements'

// Dónde se celebra en grande. En Pedidos, Mesas o cocina solo aparece un aviso discreto:
// en plena hora pico no se interrumpe a nadie, y la celebración espera al Resumen.
function isCelebrationRoute(pathname: string) {
    return pathname === '/dashboard' || pathname.startsWith('/dashboard/achievements')
}

export function AchievementsRuntime() {
    const pathname = usePathname()
    if (pathname === '/create-menu' || pathname.startsWith('/dashboard/account')) return null
    return <ActiveAchievementsRuntime pathname={pathname} />
}

function ActiveAchievementsRuntime({ pathname }: { pathname: string }) {
    const achievements = useAchievements()
    const markSeen = useMarkAchievementsSeen()
    const [dismissedToasts, setDismissedToasts] = useState<ReadonlySet<string>>(new Set())
    const data = achievements.data
    const unseen = unlockedAchievements(data).filter((achievement) => !achievement.seen)
    const fresh = unseen.filter((achievement) => !achievement.retroactive)
    const backlog = unseen.filter((achievement) => achievement.retroactive)
    const celebrate = isCelebrationRoute(pathname)

    function close(keys: string[]) {
        if (keys.length) markSeen.mutate(keys)
    }

    if (!data) return null

    if (celebrate && fresh.length) {
        return (
            <CelebrationDialog
                achievements={fresh}
                businessName={data.businessName}
                timezone={data.timezone}
                onClose={() => close(fresh.map((achievement) => achievement.key))}
            />
        )
    }

    if (celebrate && backlog.length) {
        return (
            <WelcomeDialog
                achievements={backlog}
                total={data.summary.unlocked}
                onClose={() => close(backlog.map((achievement) => achievement.key))}
                onOpenBook={() => close(backlog.map((achievement) => achievement.key))}
                showBookLink={!pathname.startsWith('/dashboard/achievements')}
            />
        )
    }

    const toast = fresh.find((achievement) => !dismissedToasts.has(achievement.key))
    if (!celebrate && toast) {
        return (
            <AchievementToast
                key={toast.key}
                achievement={toast}
                more={fresh.length - 1}
                onDismiss={() =>
                    setDismissedToasts(
                        (current) => new Set([...current, ...fresh.map((item) => item.key)]),
                    )
                }
            />
        )
    }
    return null
}

function CelebrationDialog({
    achievements,
    businessName,
    timezone,
    onClose,
}: {
    achievements: UnlockedAchievement[]
    businessName: string
    timezone: string
    onClose: () => void
}) {
    const sealRef = useRef<SVGSVGElement>(null)
    // El más reciente primero: es el que acaba de pasar con el último pedido.
    const [main, ...others] = achievements
    const mainKey = main?.key

    useEffect(() => {
        if (mainKey)
            posthog.capture('achievement_celebrated', {
                achievement: mainKey,
                count: achievements.length,
            })
    }, [achievements.length, mainKey])

    if (!main) return null
    return (
        <Modal open onClose={onClose} title="Logro desbloqueado" testId="achievement-celebration">
            <div className="flex flex-col items-center pb-1 text-center">
                <div className="relative mt-3 grid place-items-center">
                    <span
                        aria-hidden="true"
                        className="achievement-ink-ring absolute size-[150px] rounded-full bg-[#2451C5] opacity-0"
                    />
                    <span className="achievement-stamp-in relative">
                        <AchievementSeal
                            ref={sealRef}
                            {...sealFor(main, main.track.unit)}
                            size={164}
                        />
                    </span>
                </div>
                <div className="achievement-rise">
                    <p className="mt-6 text-sm font-semibold text-[#2451C5]">{main.track.title}</p>
                    <h3 className="mt-1 font-display text-[2rem] leading-tight tracking-[-0.045em] text-[#12234A]">
                        {main.title}
                    </h3>
                    <p className="mx-auto mt-2 max-w-sm text-[0.95rem] leading-7 text-[#4A5878]">
                        {main.description}
                    </p>
                    <p className="mt-3 font-mono text-xs uppercase tracking-[0.08em] text-[#8996A9]">
                        {formatUnlockDate(main.unlockedAt, timezone, 'long')}
                    </p>
                </div>
                {others.length > 0 && (
                    <ul className="mt-5 w-full divide-y divide-[#E8EEF6] border-y border-[#E8EEF6] text-left">
                        {others.map((achievement) => (
                            <li key={achievement.key} className="flex items-center gap-3 py-2.5">
                                <AchievementSeal
                                    {...sealFor(achievement, achievement.track.unit)}
                                    size={36}
                                    className="shrink-0"
                                />
                                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[#12234A]">
                                    {achievement.title}
                                </span>
                                <span className="shrink-0 text-xs text-[#8996A9]">
                                    {achievement.track.title}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                <div className="mt-6 w-full space-y-2">
                    <ShareAchievementButton
                        achievement={main}
                        unit={main.track.unit}
                        businessName={businessName}
                        timezone={timezone}
                        sealRef={sealRef}
                    />
                    <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#C9D7EA] bg-white px-4 text-sm font-bold text-[#243556] transition-colors hover:border-[#9EB3D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451C5]"
                    >
                        Seguir
                    </button>
                </div>
            </div>
        </Modal>
    )
}

function WelcomeDialog({
    achievements,
    total,
    onClose,
    onOpenBook,
    showBookLink,
}: {
    achievements: UnlockedAchievement[]
    total: number
    onClose: () => void
    onOpenBook: () => void
    showBookLink: boolean
}) {
    const shown = achievements.slice(0, 8)
    return (
        <Modal
            open
            onClose={onClose}
            title={`Ya llevas ${total} ${total === 1 ? 'logro' : 'logros'}`}
            description="Revisamos tu historial: estos sellos ya los ganaste, con la fecha real en que pasó."
            testId="achievement-welcome"
        >
            <ul className="grid grid-cols-4 gap-3 sm:gap-4" aria-label="Logros ganados">
                {shown.map((achievement) => (
                    <li key={achievement.key} className="flex flex-col items-center text-center">
                        <AchievementSeal
                            {...sealFor(achievement, achievement.track.unit)}
                            size={60}
                        />
                        <span className="mt-1.5 line-clamp-2 text-[0.75rem] font-semibold leading-4 text-[#243556]">
                            {achievement.title}
                        </span>
                    </li>
                ))}
            </ul>
            {achievements.length > shown.length && (
                <p className="mt-4 text-center text-sm text-[#65738A]">
                    y {achievements.length - shown.length} más en tu libreta.
                </p>
            )}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
                {showBookLink ? (
                    <Link
                        href="/dashboard/achievements"
                        onClick={onOpenBook}
                        className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-[#2451C5] px-4 text-sm font-bold text-white transition-colors hover:bg-[#1E40AF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451C5]"
                    >
                        Ver mi libreta
                    </Link>
                ) : null}
                <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-[#C9D7EA] bg-white px-4 text-sm font-bold text-[#243556] transition-colors hover:border-[#9EB3D8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451C5]"
                >
                    Listo
                </button>
            </div>
        </Modal>
    )
}

function AchievementToast({
    achievement,
    more,
    onDismiss,
}: {
    achievement: UnlockedAchievement
    more: number
    onDismiss: () => void
}) {
    const dismissRef = useRef(onDismiss)
    useEffect(() => {
        dismissRef.current = onDismiss
    }, [onDismiss])
    useEffect(() => {
        const timer = window.setTimeout(() => dismissRef.current(), 12_000)
        return () => window.clearTimeout(timer)
    }, [])

    return (
        <div className="pointer-events-none fixed bottom-[calc(var(--mobile-nav-h)+1rem)] left-4 z-[110] w-[min(22rem,calc(100vw-2rem))] sm:bottom-6 sm:left-6">
            <section
                role="status"
                aria-live="polite"
                className="pointer-events-auto rounded-2xl border border-[#DCE5F3] bg-white p-3.5 shadow-[0_12px_36px_rgb(18_35_74_/_0.16)] motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
            >
                <div className="flex items-center gap-3">
                    <AchievementSeal
                        {...sealFor(achievement, achievement.track.unit)}
                        size={44}
                        className="shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#2451C5]">
                            Logro desbloqueado{more > 0 ? ` (+${more})` : ''}
                        </p>
                        <p className="truncate text-sm font-bold text-[#12234A]">
                            {achievement.title}
                        </p>
                        <Link
                            href="/dashboard/achievements"
                            onClick={onDismiss}
                            className="text-sm font-semibold text-[#2451C5] outline-none hover:text-[#1E40AF] focus-visible:rounded focus-visible:ring-2 focus-visible:ring-[#2451C5]"
                        >
                            Verlo
                        </Link>
                    </div>
                    <button
                        data-tooltip="Cierra el aviso del logro"
                        type="button"
                        onClick={onDismiss}
                        aria-label="Cerrar aviso de logro"
                        className="grid size-8 shrink-0 place-items-center self-start rounded-lg text-[#8996A9] hover:bg-[#F2F5FA] hover:text-[#243556] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2451C5]"
                    >
                        <X className="size-4" aria-hidden="true" />
                    </button>
                </div>
            </section>
        </div>
    )
}
