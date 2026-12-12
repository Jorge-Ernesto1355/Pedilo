import { useRef, type ReactNode } from 'react'
import { act, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const inventoryApi = vi.hoisted(() => ({ getProductRecipes: vi.fn() }))
vi.mock('@/app/(protected)/dashboard/inventory/inventoryApi', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...inventoryApi,
}))

import { useAuthStore } from '@/store/authStore'
import { recipeQueryKey } from '@/app/(protected)/dashboard/inventory/useInventory'
import {
    RECIPE_PREFETCH_BATCH_SIZE,
    RECIPE_PREFETCH_BATCH_WINDOW_MS,
    RECIPE_PREFETCH_DWELL_MS,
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
const batches = () => inventoryApi.getProductRecipes.mock.calls.map(([, ids]) => ids as string[])
const requestedIds = () => batches().flat()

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
    inventoryApi.getProductRecipes.mockImplementation(async (_business: string, ids: string[]) =>
        Object.fromEntries(ids.map((id) => [id, { lines: [], templates: [] }])),
    )
})
afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
})

async function settle(ms = RECIPE_PREFETCH_DWELL_MS + RECIPE_PREFETCH_BATCH_WINDOW_MS) {
    await act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
    })
}

describe('recipe prefetch for products on screen', () => {
    it('loads nothing until the catalog is painted', () => {
        renderCatalog(['a', 'b'], false)
        expect(FakeIntersectionObserver.instances).toHaveLength(0)
        expect(inventoryApi.getProductRecipes).not.toHaveBeenCalled()
    })

    it('loads only the products in view, after they stay there a moment', async () => {
        renderCatalog(['a', 'b', 'c', 'd'])
        act(() => observer().emit([card('a'), card('b')]))
        await settle(RECIPE_PREFETCH_DWELL_MS + RECIPE_PREFETCH_BATCH_WINDOW_MS - 1)
        expect(inventoryApi.getProductRecipes).not.toHaveBeenCalled()
        await settle(1)
        // Las dos tarjetas salen en una sola consulta.
        expect(batches()).toEqual([['a', 'b']])
        expect(
            client.getQueryData(recipeQueryKey('business-1', { kind: 'products', id: 'a' })),
        ).toEqual({ lines: [], templates: [] })
    })

    it('skips products that only passed by during a fast scroll', async () => {
        renderCatalog(['a', 'b'])
        act(() => observer().emit([card('a')]))
        await settle(50)
        act(() => observer().emit([], [card('a')]))
        await settle()
        expect(inventoryApi.getProductRecipes).not.toHaveBeenCalled()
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

    it(`splits a long list into batches of ${RECIPE_PREFETCH_BATCH_SIZE}`, async () => {
        const ids = Array.from({ length: RECIPE_PREFETCH_BATCH_SIZE + 5 }, (_, i) => `p${i}`)
        renderCatalog(ids)
        act(() => observer().emit(ids.map(card)))
        await settle()
        expect(batches().map((batch) => batch.length)).toEqual([RECIPE_PREFETCH_BATCH_SIZE, 5])
    })

    it('asks again later for products whose batch failed', async () => {
        inventoryApi.getProductRecipes.mockRejectedValueOnce(new Error('network'))
        renderCatalog(['a', 'b'])
        act(() => observer().emit([card('a')]))
        await settle()
        act(() => observer().emit([card('a')], [card('a')]))
        act(() => observer().emit([], [card('a')]))
        act(() => observer().emit([card('a')]))
        await settle()
        expect(requestedIds()).toEqual(['a', 'a'])
    })

    it('does not ask again for a recipe that is already fresh', async () => {
        client.setQueryData(recipeQueryKey('business-1', { kind: 'products', id: 'a' }), {
            lines: [],
            templates: [],
        })
        renderCatalog(['a'])
        act(() => observer().emit([card('a')]))
        await settle()
        expect(inventoryApi.getProductRecipes).not.toHaveBeenCalled()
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
