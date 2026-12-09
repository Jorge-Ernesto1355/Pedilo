import { describe, expect, it } from 'vitest'
import { ApiError } from '@/app/auth/lib/client/api-error'
import type { Order } from '@/src/lib/api/order-types'
import {
    composeRejectReason,
    decisionFailure,
    formatWaiting,
    itemCount,
    paymentSummary,
    sortRequests,
    takenOutcome,
    waitingMinutes,
} from '@/app/(protected)/dashboard/features/orders/requests/requestRules'
import {
    loadSavedTracking,
    trackingRefetchInterval,
} from '@/app/menu/[slug]/features/public-menu/orderTracking'

const T0 = new Date('2026-12-04T18:00:00.000Z').getTime()

describe('reject reason', () => {
    it('needs a reason, and a message for «Otro motivo»', () => {
        expect(composeRejectReason(null, 'hola')).toBeNull()
        expect(composeRejectReason('other', '   ')).toBeNull()
        expect(composeRejectReason('other', ' Cerramos  temprano ')).toBe('Cerramos temprano')
        expect(composeRejectReason('saturated', '')).toBe('Negocio temporalmente saturado')
        expect(composeRejectReason('unavailable', 'Sin pastor')).toBe(
            'Productos no disponibles. Sin pastor',
        )
    })

    it('always fits the 200 characters the server keeps', () => {
        const reason = composeRejectReason('cannot-serve', 'x'.repeat(500))!
        expect(reason.length).toBeLessThanOrEqual(200)
    })
})

describe('request summary', () => {
    const order = (id: string, minute: number, number: number) =>
        ({
            id,
            orderNumber: number,
            createdAt: new Date(T0 + minute * 60_000).toISOString(),
            items: [{ quantity: 2 }, { quantity: 1 }],
        }) as unknown as Order

    it('counts pieces, waiting minutes and sorts oldest first', () => {
        expect(itemCount(order('a', 0, 1))).toBe(3)
        expect(waitingMinutes(order('a', 0, 1), T0 + 65 * 60_000)).toBe(65)
        expect(formatWaiting(0)).toBe('Ahora')
        expect(formatWaiting(65)).toBe('1 h 05 min')
        expect(
            sortRequests([order('b', 5, 2), order('a', 0, 1), order('c', 5, 3)]).map((o) => o.id),
        ).toEqual(['a', 'b', 'c'])
    })

    it('reports payment status from real data only', () => {
        expect(paymentSummary({ paymentMethod: 'CASH' })).toMatchObject({ paid: false })
        expect(
            paymentSummary({ paymentMethod: 'TRANSFER', transferConfirmedAt: '2026-12-04' }),
        ).toMatchObject({ status: 'Transferencia recibida', paid: true })
    })
})

describe('decision failures', () => {
    it('tells apart a lost race from a connection error', () => {
        expect(decisionFailure(new ApiError({ message: 'x', status: 409 }))).toBe('taken')
        expect(decisionFailure(new ApiError({ message: 'x', status: 404 }))).toBe('gone')
        expect(decisionFailure(new Error('Network Error'))).toBe('failed')
        expect(takenOutcome('PREPARING')).toBe('accepted')
        expect(takenOutcome('REJECTED')).toBe('rejected')
        expect(takenOutcome(undefined)).toBe('unknown')
    })
})

describe('customer tracking', () => {
    it('polls often while under review and stops once rejected', () => {
        expect(trackingRefetchInterval(undefined, false)).toBe(5_000)
        expect(trackingRefetchInterval('REVIEWING', false)).toBe(5_000)
        expect(trackingRefetchInterval('ACCEPTED', false)).toBe(60_000)
        expect(trackingRefetchInterval('REJECTED', false)).toBe(false)
        expect(trackingRefetchInterval('REJECTED', true)).toBe(15_000)
    })

    it('forgets bad or old saved orders', () => {
        const key = 'pedilo:order-tracking:fonda'
        window.localStorage.setItem(
            key,
            JSON.stringify({ token: 'bad', orderNumber: 1, savedAt: T0 }),
        )
        expect(loadSavedTracking('fonda', T0)).toBeNull()
        expect(window.localStorage.getItem(key)).toBeNull()
        const token = 'k'.repeat(43)
        window.localStorage.setItem(key, JSON.stringify({ token, orderNumber: 7, savedAt: T0 }))
        expect(loadSavedTracking('fonda', T0 + 60_000)).toMatchObject({ token, orderNumber: 7 })
        expect(loadSavedTracking('fonda', T0 + 13 * 60 * 60_000)).toBeNull()
    })
})
