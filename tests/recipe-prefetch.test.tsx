import { useRef, type ReactNode } from 'react'
import { act, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const inventoryApi = vi.hoisted(() => ({ getRecipe: vi.fn() }))
vi.mock('@/app/(protected)/dashboard/inventory/inventoryApi', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...inventoryApi,
}))

import { useAuthStore } from '@/store/authStore'
import { recipeQueryKey } from '@/app/(protected)/dashboard/inventory/useInventory'
import {
    RECIPE_PREFETCH_DWELL_MS,
    RECIPE_PREFETCH_PARALLEL,
    useVisibleRecipePrefetch,
} from '@/app/(protected)/dashboard/features/orders/useVisibleRecipePrefetch'

// IntersectionObserver de prueba: la prueba decide qué tarjeta "se ve".
class FakeIntersectionObserver {
    static instances: FakeIntersectionObserver[] = []
    observed = new Set<Element>()
    constructor(private readonly callback: IntersectionObserverCallback) {
        FakeIntersectionObserver.instances.push(this)
    }
    observe(element: Element) {
        this.observed.add(element)
    }
    unobserve(element: Element) {
        this.observed.delete(element)
    }
    disconnect() {
        this.observed.clear()
    }
    takeRecords() {
        return []
    }
    emit(visible: Element[], hidden: Element[] = []) {
        this.callback(
            [
                ...visible.map((target) => ({ target, isIntersecting: true })),
                ...hidden.map((target) => ({ target, isIntersecting: false })),
            ] as IntersectionObserverEntry[],
            this as unknown as IntersectionObserver,
        )
    }
}

const observer = () => FakeIntersectionObserver.instances.at(-1)!
const card = (id: string) => document.querySelector(`[data-product-id="${id}"]`)!
const requestedIds = () => inventoryApi.getRecipe.mock.calls.map(([, target]) => target.id)

let client: QueryClient

function Catalog({ ids, ready }: { ids: string[]; ready: boolean }) {
    const ref = useRef<HTMLDivElement>(null)
    useVisibleRecipePrefetch(ref, ready)
    return (
        <div ref={ref}>
            {ids.map((id) => (
                <article key={id} data-product-id={id} />
            ))}
        </div>
    )
}

function renderCatalog(ids: string[], ready = true) {
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    )
    return render(<Catalog ids={ids} ready={ready} />, { wrapper })
}

beforeEach(() => {
    vi.useFakeTimers()
    FakeIntersectionObserver.instances = []
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    useAuthStore.setState({ user: { id: 'user-1', businessId: 'business-1' } as never })
    inventoryApi.getRecipe.mockResolvedValue([])
})
afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
})

async function settle(ms = RECIPE_PREFETCH_DWELL_MS) {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
    })
}

describe('recipe prefetch for products on screen', () => {
    it('loads nothing until the catalog is painted', () => {
        renderCatalog(['a', 'b'], false)
        expect(FakeIntersectionObserver.instances).toHaveLength(0)
        expect(inventoryApi.getRecipe).not.toHaveBeenCalled()
    })

    it('loads only the products in view, after they stay there a moment', async () => {
        renderCatalog(['a', 'b', 'c', 'd'])
        act(() => observer().emit([card('a'), card('b')]))
        await settle(RECIPE_PREFETCH_DWELL_MS - 1)
        expect(inventoryApi.getRecipe).not.toHaveBeenCalled()
        await settle(1)
        expect(requestedIds()).toEqual(['a', 'b'])
        expect(
            client.getQueryData(recipeQueryKey('business-1', { kind: 'products', id: 'a' })),
        ).toEqual([])
    })

    it('skips products that only passed by during a fast scroll', async () => {
        renderCatalog(['a', 'b'])
        act(() => observer().emit([card('a')]))
        await settle(50)
        act(() => observer().emit([], [card('a')]))
        await settle()
        expect(inventoryApi.getRecipe).not.toHaveBeenCalled()
    })

    it('loads what scrolls into view later, and never the same product twice', async () => {
        renderCatalog(['a', 'b', 'c'])
        act(() => observer().emit([card('a')]))
        await settle()
        act(() => observer().emit([card('b')], [card('a')]))
        await settle()
        act(() => observer().emit([card('a')], [card('b')]))
        await settle()
        expect(requestedIds()).toEqual(['a', 'b'])
    })

    it(`keeps at most ${RECIPE_PREFETCH_PARALLEL} requests running at a time`, async () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f']
        const pending: Array<() => void> = []
        inventoryApi.getRecipe.mockImplementation(
            () => new Promise((resolve) => pending.push(() => resolve([]))),
        )
        renderCatalog(ids)
        act(() => observer().emit(ids.map(card)))
        await settle()
        expect(inventoryApi.getRecipe).toHaveBeenCalledTimes(RECIPE_PREFETCH_PARALLEL)
        await act(async () => {
            pending.shift()!()
            await vi.advanceTimersByTimeAsync(0)
        })
        expect(inventoryApi.getRecipe).toHaveBeenCalledTimes(RECIPE_PREFETCH_PARALLEL + 1)
    })

    it('does not ask again for a recipe that is already fresh', async () => {
        client.setQueryData(recipeQueryKey('business-1', { kind: 'products', id: 'a' }), [])
        renderCatalog(['a'])
        act(() => observer().emit([card('a')]))
        await settle()
        expect(inventoryApi.getRecipe).not.toHaveBeenCalled()
    })

    it('observes cards painted later (switching category)', async () => {
        const view = renderCatalog(['a'])
        view.rerender(<Catalog ids={['x', 'y']} ready />)
        await act(async () => {
            await vi.advanceTimersByTimeAsync(0)
        })
        expect(observer().observed.has(card('x'))).toBe(true)
        act(() => observer().emit([card('y')]))
        await settle()
        expect(requestedIds()).toEqual(['y'])
    })
})
