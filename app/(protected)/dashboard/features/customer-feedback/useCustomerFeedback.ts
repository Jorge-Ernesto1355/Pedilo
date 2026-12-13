'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { notify } from '@/src/lib/notifications/notify'
import {
    getFeedbackList,
    getFeedbackSummary,
    resolveFeedback,
    type FeedbackEntry,
    type FeedbackListView,
    type FeedbackPeriod,
} from './customerFeedbackApi'

function useScope() {
    const user = useAuthStore((state) => state.user)
    return { userId: user?.id, businessId: user?.businessId }
}

const root = (userId?: string, businessId?: string | null) =>
    ['dashboard', 'customer-feedback', userId ?? 'anonymous', businessId ?? 'none'] as const

export function useFeedbackSummary(period: FeedbackPeriod, enabled = true) {
    const { userId, businessId } = useScope()
    return useQuery({
        queryKey: [...root(userId, businessId), 'summary', period],
        queryFn: () => getFeedbackSummary(period),
        enabled: enabled && Boolean(userId && businessId),
        staleTime: 60 * 1000,
    })
}

export function useFeedbackList(view: FeedbackListView, period: FeedbackPeriod, enabled = true) {
    const { userId, businessId } = useScope()
    return useQuery({
        queryKey: [...root(userId, businessId), 'list', view, view === 'recent' ? period : 'all'],
        queryFn: () => getFeedbackList(view, period),
        enabled: enabled && Boolean(userId && businessId),
        staleTime: 60 * 1000,
    })
}

/** "Ya lo atendí": sale de pendientes al instante; si falla, regresa y se avisa. */
export function useResolveFeedback() {
    const queryClient = useQueryClient()
    const { userId, businessId } = useScope()
    const scope = root(userId, businessId)
    const attentionKey = [...scope, 'list', 'attention', 'all']
    return useMutation({
        mutationFn: (entry: FeedbackEntry) => resolveFeedback(entry.id),
        onMutate: async (entry) => {
            await queryClient.cancelQueries({ queryKey: attentionKey })
            const previous = queryClient.getQueryData<FeedbackEntry[]>(attentionKey)
            queryClient.setQueryData<FeedbackEntry[]>(attentionKey, (current) =>
                current?.filter((item) => item.id !== entry.id),
            )
            return { previous }
        },
        onError: (_error, _entry, context) => {
            if (context?.previous) queryClient.setQueryData(attentionKey, context.previous)
            notify.error({
                title: 'No se pudo marcar como atendida',
                description: 'Revisa tu conexión e inténtalo de nuevo.',
            })
        },
        onSettled: () => {
            void queryClient.invalidateQueries({ queryKey: scope })
        },
    })
}
