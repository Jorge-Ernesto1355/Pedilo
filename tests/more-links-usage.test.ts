import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '@/store/authStore'
import {
    MORE_USAGE_HALF_LIFE_MS,
    addVisit,
    decayedScore,
    loadMoreUsage,
    moreUsageKey,
    rankMoreLinks,
    recordMoreVisit,
    useTrackMoreVisits,
    type MoreUsage,
} from '@/app/(protected)/dashboard/components/moreLinksUsage'

const links = [
    { href: '/dashboard/products' },
    { href: '/dashboard/sales' },
    { href: '/dashboard/customers' },
    { href: '/dashboard/discounts' },
    { href: '/dashboard/achievements' },
]
const order = (usage: MoreUsage, now: number) =>
    rankMoreLinks(links, usage, now).map((link) => link.href.replace('/dashboard/', ''))
const NOW = Date.UTC(2026, 11, 12)

afterEach(() => window.localStorage.clear())

describe('more menu order', () => {
    it('keeps the default order without usage', () => {
        expect(order({}, NOW)).toEqual([
            'products',
            'sales',
            'customers',
            'discounts',
            'achievements',
        ])
    })

    it('puts the most visited first and breaks ties with the default order', () => {
        let usage: MoreUsage = {}
        usage = addVisit(usage, '/dashboard/achievements', NOW)
        usage = addVisit(usage, '/dashboard/achievements', NOW)
        usage = addVisit(usage, '/dashboard/customers', NOW)
        usage = addVisit(usage, '/dashboard/sales', NOW)
        expect(order(usage, NOW)).toEqual([
            'achievements',
            'sales',
            'customers',
            'products',
            'discounts',
        ])
    })

    it('gives recent visits more weight than old ones', () => {
        const old = NOW - 3 * MORE_USAGE_HALF_LIFE_MS
        let usage: MoreUsage = {}
        // 4 visitas hace tres vidas medias pesan 0.5; 1 visita de hoy pesa 1.
        for (let i = 0; i < 4; i += 1) usage = addVisit(usage, '/dashboard/discounts', old)
        usage = addVisit(usage, '/dashboard/sales', NOW)
        expect(decayedScore(usage['/dashboard/discounts'], NOW)).toBeCloseTo(0.5)
        expect(order(usage, NOW).slice(0, 2)).toEqual(['sales', 'discounts'])
    })

    it('does not mutate the default list', () => {
        const before = links.map((link) => link.href)
        rankMoreLinks(links, addVisit({}, '/dashboard/achievements', NOW), NOW)
        expect(links.map((link) => link.href)).toEqual(before)
    })
})

describe('more menu storage', () => {
    it('is per account and business', () => {
        expect(moreUsageKey(undefined, 'b1')).toBeNull()
        expect(moreUsageKey('u1', 'b1')).not.toEqual(moreUsageKey('u1', 'b2'))
    })

    it('records visits on this device', () => {
        const key = moreUsageKey('u1', 'b1')
        recordMoreVisit(key, '/dashboard/sales', NOW)
        recordMoreVisit(key, '/dashboard/sales', NOW)
        expect(loadMoreUsage(key)['/dashboard/sales']).toEqual({ score: 2, at: NOW })
    })

    it('ignores corrupt data', () => {
        const key = moreUsageKey('u1', 'b1')!
        window.localStorage.setItem(key, '{not json')
        expect(loadMoreUsage(key)).toEqual({})
        window.localStorage.setItem(
            key,
            JSON.stringify({
                '/dashboard/sales': { score: 'x', at: 1 },
                '/dashboard/products': { score: 2, at: 1 },
            }),
        )
        expect(Object.keys(loadMoreUsage(key))).toEqual(['/dashboard/products'])
    })
})

describe('visit tracking', () => {
    it('counts entering a section once, not every move inside it', () => {
        useAuthStore.setState({ user: { id: 'u1', businessId: 'b1' } as never })
        const key = moreUsageKey('u1', 'b1')
        const { rerender } = renderHook(({ path }) => useTrackMoreVisits(path, links), {
            initialProps: { path: '/dashboard/sales' },
        })
        rerender({ path: '/dashboard/sales?periodo=7d' })
        rerender({ path: '/dashboard/sales/detalle' })
        expect(loadMoreUsage(key)['/dashboard/sales']?.score).toBe(1)
        rerender({ path: '/dashboard/orders' })
        rerender({ path: '/dashboard/sales' })
        expect(loadMoreUsage(key)['/dashboard/sales']?.score).toBeCloseTo(2)
        expect(loadMoreUsage(key)['/dashboard/orders']).toBeUndefined()
    })
})
