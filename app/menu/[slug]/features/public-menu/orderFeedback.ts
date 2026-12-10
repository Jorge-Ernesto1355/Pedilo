'use client'

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ApiError, normalizeApiError } from '@/app/auth/lib/client/api-error'
import { publicApiClient } from '@/src/lib/api/publicClient'
import type { OrderFulfillmentType } from '@/src/lib/api/order-types'
import type { OrderTracking } from './orderTracking'

// Opinión privada del cliente sobre su pedido: se manda con la misma llave del seguimiento y
// solo la ve el restaurante.

export const FEEDBACK_ISSUES = [
    'SLOW',
    'COLD',
    'MISSING_ITEM',
    'WRONG_ITEM',
    'TASTE',
    'PORTION',
    'PACKAGING',
    'SERVICE',
] as const
export type FeedbackIssue = (typeof FEEDBACK_ISSUES)[number]

export const FEEDBACK_ISSUE_LABEL: Record<FeedbackIssue, string> = {
    SLOW: 'Tardó mucho',
    COLD: 'Llegó frío',
    MISSING_ITEM: 'Faltó algo',
    WRONG_ITEM: 'Vino algo equivocado',
    TASTE: 'El sabor',
    PORTION: 'La porción',
    PACKAGING: 'El empaque',
    SERVICE: 'La atención',
}

export const FEEDBACK_COMMENT_MAX = 280

export const RATING_LABEL = ['', 'Muy mal', 'Mal', 'Regular', 'Bien', '¡Excelente!'] as const

/** El empaque no aplica a lo que se comió en el local. */
export function issuesFor(fulfillmentType: OrderFulfillmentType): FeedbackIssue[] {
    return FEEDBACK_ISSUES.filter(
        (issue) => issue !== 'PACKAGING' || fulfillmentType !== 'DINE_IN',
    )
}

export type OrderFeedbackInput = {
    rating: number
    issues: FeedbackIssue[]
    comment: string | null
}

export async function sendOrderFeedback(token: string, input: OrderFeedbackInput) {
    try {
        const { data } = await publicApiClient.post<{ feedback: { rating: number } }>(
            `/public/orders/track/${encodeURIComponent(token)}/feedback`,
            input,
        )
        return data.feedback
    } catch (error) {
        throw normalizeApiError(error)
    }
}

export function useSendOrderFeedback(token: string) {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: OrderFeedbackInput) => sendOrderFeedback(token, input),
        onSuccess: (feedback) => {
            // El seguimiento ya no pide calificar: muestra el agradecimiento.
            queryClient.setQueryData<OrderTracking>(['order-tracking', token], (current) =>
                current ? { ...current, feedback, canRate: false } : current,
            )
        },
        onError: (error) => {
            // Ya se había calificado (p. ej. desde otra pestaña): se muestra como enviada.
            if (error instanceof ApiError && error.code === 'FEEDBACK_ALREADY_SENT') {
                void queryClient.invalidateQueries({ queryKey: ['order-tracking', token] })
            }
        },
    })
}
