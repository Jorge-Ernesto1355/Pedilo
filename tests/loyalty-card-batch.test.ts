import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({ apiClient: api }))

import { findLoyaltyCardBatched } from '@/app/components/loyalty/loyaltyOwnerApi'

function card(customerId: string) {
    return {
        id: `card-${customerId}`,
        customer: { id: customerId, name: customerId, phone: null },
        stamps: 3,
        cyclesCompleted: 0,
        availableRewards: 0,
        lastStampAt: null,
        cardToken: `token-${customerId}`,
    }
}

function listed(ids: string[]) {
    return {
        data: {
            cards: ids.map(card),
            stampsRequired: 8,
            page: 1,
            limit: ids.length,
            total: ids.length,
        },
    }
}

describe('findLoyaltyCardBatched', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    it('agrupa las búsquedas de la misma ventana en una sola consulta', async () => {
        api.get.mockImplementation(
            async (_url: string, config: { params: { customerIds: string } }) =>
                listed(config.params.customerIds.split(',')),
        )

        const lookups = [
            findLoyaltyCardBatched('a'),
            findLoyaltyCardBatched('b'),
            findLoyaltyCardBatched('a'),
        ]
        await vi.advanceTimersByTimeAsync(30)
        const [first, second, repeated] = await Promise.all(lookups)

        expect(api.get).toHaveBeenCalledTimes(1)
        expect(api.get.mock.calls[0][1].params).toMatchObject({ customerIds: 'a,b', limit: 2 })
        expect(first).toEqual({ card: card('a'), stampsRequired: 8 })
        expect(second.card?.cardToken).toBe('token-b')
        expect(repeated).toEqual(first)
    })

    it('devuelve null para el cliente sin tarjeta', async () => {
        api.get.mockResolvedValue(listed([]))
        const lookup = findLoyaltyCardBatched('sin-tarjeta')
        await vi.advanceTimersByTimeAsync(30)
        await expect(lookup).resolves.toEqual({ card: null, stampsRequired: 8 })
    })

    it('parte en grupos de 50 clientes', async () => {
        api.get.mockImplementation(
            async (_url: string, config: { params: { customerIds: string } }) =>
                listed(config.params.customerIds.split(',')),
        )
        const ids = Array.from({ length: 120 }, (_, index) => `c${index}`)
        const lookups = ids.map((id) => findLoyaltyCardBatched(id))
        await vi.advanceTimersByTimeAsync(30)
        const results = await Promise.all(lookups)

        expect(
            api.get.mock.calls.map((call) => call[1].params.customerIds.split(',').length),
        ).toEqual([50, 50, 20])
        expect(results.every((result, index) => result.card?.customer.id === ids[index])).toBe(true)
    })

    it('si la consulta falla, rechaza las búsquedas de ese grupo', async () => {
        api.get.mockRejectedValue(new Error('network'))
        const lookup = findLoyaltyCardBatched('x')
        const settled = expect(lookup).rejects.toBeTruthy()
        await vi.advanceTimersByTimeAsync(30)
        await settled
    })
})
