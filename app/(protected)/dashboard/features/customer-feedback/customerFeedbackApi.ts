import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { apiClient } from '@/src/lib/api/client'
import type { OrderFulfillmentType } from '@/src/lib/api/order-types'
import type { FeedbackIssue } from '@/app/menu/[slug]/features/public-menu/orderFeedback'

export type FeedbackPeriod = 'today' | '7d' | '30d' | 'thisMonth'
export type FeedbackListView = 'attention' | 'recent'

export type FeedbackSummary = {
    count: number
    /** Promedio con un decimal; null sin opiniones en el periodo. */
    average: number | null
    /** Opiniones de 1, 2, 3, 4 y 5 estrellas (índice 0 = 1 estrella). */
    distribution: [number, number, number, number, number]
    issues: Array<{ issue: FeedbackIssue; count: number }>
    previous: { count: number; average: number | null }
    /** Opiniones de 1 a 3 estrellas que nadie ha atendido (de cualquier fecha). */
    needs_attention: number
    meta: { timezone: string }
}

export type FeedbackEntry = {
    id: string
    rating: number
    issues: FeedbackIssue[]
    comment: string | null
    created_at: string
    resolved_at: string | null
    order: {
        id: string
        order_number: number
        fulfillment_type: OrderFulfillmentType
        total: number
        created_at: string
        items: Array<{ name: string; quantity: number }>
    }
    customer: { name: string | null; phone: string | null }
}

const credentials = { withCredentials: true }

export async function getFeedbackSummary(period: FeedbackPeriod) {
    try {
        const { data } = await apiClient.get<{ data: FeedbackSummary }>(
            '/businesses/feedback/summary',
            { ...credentials, params: { period } },
        )
        return data.data
    } catch (error) {
        throw normalizeApiError(error)
    }
}

export async function getFeedbackList(view: FeedbackListView, period: FeedbackPeriod) {
    try {
        const { data } = await apiClient.get<{ data: FeedbackEntry[] }>('/businesses/feedback', {
            ...credentials,
            params: { view, period },
        })
        return data.data
    } catch (error) {
        throw normalizeApiError(error)
    }
}

export async function resolveFeedback(feedbackId: string) {
    try {
        const { data } = await apiClient.post<{ data: { id: string; resolved_at: string } }>(
            `/businesses/feedback/${encodeURIComponent(feedbackId)}/resolve`,
            undefined,
            credentials,
        )
        return data.data
    } catch (error) {
        throw normalizeApiError(error)
    }
}
