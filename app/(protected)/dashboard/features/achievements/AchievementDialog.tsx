'use client'

import { useRef } from 'react'
import { Modal } from '@/app/components/ui/Modal'
import { AchievementSeal } from './AchievementSeal'
import { formatAmount, formatRemaining, formatUnlockDate, sealFor } from './achievementFormat'
import type { Achievement, AchievementTrack } from './achievementsApi'
import { ShareAchievementButton } from './ShareAchievementButton'
import { ProgressBar } from './ProgressBar'

export type SelectedAchievement = {
    achievement: Achievement
    track: AchievementTrack
    isNext: boolean
}

export function AchievementDialog({
    selected,
    businessName,
    timezone,
    onClose,
}: {
    selected: SelectedAchievement | null
    businessName: string
    timezone?: string
    onClose: () => void
}) {
    const sealRef = useRef<SVGSVGElement>(null)
    const achievement = selected?.achievement
    const track = selected?.track
    const unlockedAt = achievement?.unlockedAt ?? null

    return (
        <Modal
            open={Boolean(selected)}
            onClose={onClose}
            title={track?.title ?? 'Logro'}
            testId="achievement-dialog"
        >
            {achievement && track && (
                <div className="flex flex-col items-center pb-1 text-center">
                    <AchievementSeal
                        ref={sealRef}
                        {...sealFor(achievement, track.unit, selected.isNext)}
                        size={148}
                        className="mt-2"
                    />
                    <h3 className="mt-5 font-display text-[1.75rem] leading-tight tracking-[-0.04em] text-[#12234A]">
                        {achievement.title}
                    </h3>
                    <p className="mt-2 max-w-sm text-[0.95rem] leading-7 text-[#4A5878]">
                        {achievement.description}
                    </p>
                    {unlockedAt ? (
                        <>
                            <p className="mt-4 font-mono text-xs uppercase tracking-[0.08em] text-[#8996A9]">
                                Ganado el {formatUnlockDate(unlockedAt, timezone, 'long')}
                            </p>
                            <div className="mt-6 w-full">
                                <ShareAchievementButton
                                    achievement={{ ...achievement, unlockedAt }}
                                    unit={track.unit}
                                    businessName={businessName}
                                    timezone={timezone}
                                    sealRef={sealRef}
                                />
                            </div>
                        </>
                    ) : achievement.progress ? (
                        <div className="mt-6 w-full rounded-2xl border border-[#DCE5F3] bg-[#F8FAFE] p-4 text-left">
                            <div className="flex items-baseline justify-between gap-3 text-sm">
                                <span className="font-semibold text-[#12234A]">
                                    {formatRemaining(
                                        achievement.progress.current,
                                        achievement.progress.target,
                                        track.unit,
                                    )}
                                </span>
                                <span className="shrink-0 tabular-nums text-[#65738A]">
                                    {formatAmount(
                                        achievement.progress.current,
                                        track.unit?.kind === 'money' ? track.unit : null,
                                    )}{' '}
                                    de {formatAmount(achievement.progress.target, track.unit)}
                                </span>
                            </div>
                            <ProgressBar
                                value={achievement.progress.current / achievement.progress.target}
                                className="mt-3"
                                label={`Avance hacia ${achievement.title}`}
                            />
                        </div>
                    ) : null}
                </div>
            )}
        </Modal>
    )
}
