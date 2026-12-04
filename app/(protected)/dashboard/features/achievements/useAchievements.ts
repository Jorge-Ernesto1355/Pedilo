'use client'

import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import {
    getAchievements,
    markAchievementsSeen,
    type Achievement,
    type AchievementsResponse,
    type AchievementTrack,
} from './achievementsApi'

export const achievementsQueryKey = (userId: string) =>
    ['dashboard', 'achievements', userId] as const

export function useAchievements({ enabled = true }: { enabled?: boolean } = {}) {
    const user = useAuthStore((state) => state.user)
    return useQuery({
        queryKey: achievementsQueryKey(user?.id ?? 'anonymous'),
        queryFn: getAchievements,
        enabled: enabled && Boolean(user?.id && user.businessId),
        // Los pedidos nuevos refrescan los logros (ver scheduleAchievementsRefresh); no
        // hace falta volver a pedirlos en cada montaje.
        staleTime: 60 * 1000,
        refetchOnWindowFocus: false,
        retry: 1,
    })
}

export function useMarkAchievementsSeen() {
    const user = useAuthStore((state) => state.user)
    const queryClient = useQueryClient()
    const key = achievementsQueryKey(user?.id ?? 'anonymous')
    return useMutation({
        mutationFn: markAchievementsSeen,
        // Se marca de inmediato en la caché: una celebración no debe repetirse mientras
        // responde el servidor.
        onMutate: (keys) => {
            const seen = new Set(keys)
            queryClient.setQueryData<AchievementsResponse>(key, (data) =>
                data
                    ? {
                          ...data,
                          tracks: data.tracks.map((track) => ({
                              ...track,
                              achievements: track.achievements.map((achievement) =>
                                  seen.has(achievement.key)
                                      ? { ...achievement, seen: true }
                                      : achievement,
                              ),
                          })),
                      }
                    : data,
            )
        },
    })
}

let refreshTimer: number | undefined

/**
 * Un pedido nuevo o un cambio de estado pueden desbloquear logros. Se agrupan los eventos
 * de una ráfaga (hora pico) en una sola consulta.
 */
export function scheduleAchievementsRefresh(queryClient: QueryClient) {
    if (typeof window === 'undefined') return
    window.clearTimeout(refreshTimer)
    refreshTimer = window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['dashboard', 'achievements'] })
    }, 4000)
}

export type UnlockedAchievement = Achievement & {
    unlockedAt: string
    track: AchievementTrack
}

export function unlockedAchievements(
    data: AchievementsResponse | undefined,
): UnlockedAchievement[] {
    if (!data) return []
    return data.tracks
        .flatMap((track) => track.achievements.map((achievement) => ({ ...achievement, track })))
        .filter(
            (achievement): achievement is UnlockedAchievement => achievement.unlockedAt !== null,
        )
        .sort((a, b) => b.unlockedAt.localeCompare(a.unlockedAt))
}
