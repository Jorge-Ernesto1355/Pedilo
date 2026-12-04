import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { apiClient } from '@/src/lib/api/client'

export type AchievementTrackKey =
    'orders' | 'sales' | 'returning' | 'link' | 'streak' | 'customers' | 'fan' | 'menu' | 'moments'

export type AchievementUnit = {
    singular: string
    plural: string
    kind: 'count' | 'money'
}

export type AchievementProgress = { current: number; target: number }

export type Achievement = {
    key: string
    title: string
    description: string
    threshold: number
    unlockedAt: string | null
    seen: boolean
    /** Se ganó antes de que el negocio pudiera verlo: no se celebra uno por uno. */
    retroactive: boolean
    progress: AchievementProgress | null
}

export type AchievementTrack = {
    key: AchievementTrackKey
    title: string
    description: string
    unit: AchievementUnit | null
    current: number | null
    achievements: Achievement[]
}

export type NextAchievement = Achievement & {
    track: AchievementTrackKey
    unit: AchievementUnit | null
    progress: AchievementProgress
}

export type BusinessRecordKey = 'bestDaySales' | 'bestDayOrders' | 'bestWeekSales'

export type BusinessRecord = {
    key: BusinessRecordKey
    value: number
    /** YYYY-MM-DD: el día, o el lunes de la semana. */
    period: string
    previous: { value: number; period: string } | null
    /** El récord es de hoy (o de esta semana). */
    isCurrent: boolean
}

export type AchievementsResponse = {
    businessName: string
    timezone: string
    generatedAt: string
    summary: { unlocked: number; total: number }
    streak: { current: number; longest: number; activeThisWeek: boolean }
    next: NextAchievement[]
    records: BusinessRecord[]
    tracks: AchievementTrack[]
}

export async function getAchievements(): Promise<AchievementsResponse> {
    try {
        const response = await apiClient.get<AchievementsResponse>('/dashboard/achievements', {
            withCredentials: true,
        })
        return response.data
    } catch (error) {
        throw normalizeApiError(error)
    }
}

export async function markAchievementsSeen(keys: string[]): Promise<void> {
    if (!keys.length) return
    try {
        await apiClient.post('/dashboard/achievements/seen', { keys }, { withCredentials: true })
    } catch (error) {
        throw normalizeApiError(error)
    }
}
