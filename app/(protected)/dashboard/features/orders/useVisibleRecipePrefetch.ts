'use client'

import { useEffect, useRef, type RefObject } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { getRecipe } from '@/app/(protected)/dashboard/inventory/inventoryApi'
import { recipeQueryKey } from '@/app/(protected)/dashboard/inventory/useInventory'

// Nueva orden: el precio y los extras ya llegan con el catálogo; lo único que faltaba al tocar un
// producto era su receta. Se precarga solo la de los productos que se están viendo, después de
// que el catálogo ya se pintó: lo que queda fuera de la pantalla no se pide hasta que aparece.

/** La receta precargada se usa sin volver a pedirla durante este tiempo. */
export const RECIPE_PREFETCH_STALE_MS = 5 * 60_000
/** Tiempo mínimo a la vista: un scroll rápido no dispara consultas de lo que solo pasó. */
export const RECIPE_PREFETCH_DWELL_MS = 150
/** Consultas simultáneas como máximo (una pantalla llena no satura la red). */
export const RECIPE_PREFETCH_PARALLEL = 4

const CARD_SELECTOR = '[data-product-id]'

export function useVisibleRecipePrefetch(
    containerRef: RefObject<HTMLElement | null>,
    enabled: boolean,
) {
    const client = useQueryClient()
    const businessId = useAuthStore((state) => state.user?.businessId)
    // Persisten entre renders: un producto se pide una sola vez aunque cambie de categoría.
    const requested = useRef(new Set<string>())
    const waiting = useRef<string[]>([])
    const running = useRef(0)

    useEffect(() => {
        const container = containerRef.current
        if (!enabled || !businessId || !container) return
        if (typeof IntersectionObserver === 'undefined') return
        const activeBusinessId = businessId
        const requestedIds = requested.current
        const queue = waiting.current

        function isFresh(productId: string) {
            const state = client.getQueryState(
                recipeQueryKey(activeBusinessId, { kind: 'products', id: productId }),
            )
            return Boolean(
                state?.data && Date.now() - state.dataUpdatedAt < RECIPE_PREFETCH_STALE_MS,
            )
        }

        function pump() {
            while (running.current < RECIPE_PREFETCH_PARALLEL && queue.length > 0) {
                const productId = queue.shift()!
                running.current += 1
                const target = { kind: 'products', id: productId } as const
                void client
                    .prefetchQuery({
                        queryKey: recipeQueryKey(activeBusinessId, target),
                        queryFn: () => getRecipe(activeBusinessId, target),
                        staleTime: RECIPE_PREFETCH_STALE_MS,
                    })
                    .finally(() => {
                        running.current -= 1
                        pump()
                    })
            }
        }

        function request(productId: string) {
            if (requestedIds.has(productId) || isFresh(productId)) return
            requestedIds.add(productId)
            queue.push(productId)
            pump()
        }

        const timers = new Map<Element, number>()
        const intersection = new IntersectionObserver(
            (entries) => {
                for (const entry of entries) {
                    const productId = entry.target.getAttribute('data-product-id')
                    if (!productId) continue
                    const timer = timers.get(entry.target)
                    if (entry.isIntersecting) {
                        if (timer !== undefined) continue
                        timers.set(
                            entry.target,
                            window.setTimeout(() => {
                                timers.delete(entry.target)
                                request(productId)
                            }, RECIPE_PREFETCH_DWELL_MS),
                        )
                    } else if (timer !== undefined) {
                        window.clearTimeout(timer)
                        timers.delete(entry.target)
                    }
                }
            },
            { threshold: 0.25 },
        )
        const observeCards = (root: ParentNode) =>
            root.querySelectorAll(CARD_SELECTOR).forEach((card) => intersection.observe(card))
        observeCards(container)
        // Cambiar de menú o de categoría pinta tarjetas nuevas: también se observan.
        const mutations = new MutationObserver((records) => {
            for (const record of records)
                record.addedNodes.forEach((node) => {
                    if (!(node instanceof Element)) return
                    if (node.matches(CARD_SELECTOR)) intersection.observe(node)
                    observeCards(node)
                })
        })
        mutations.observe(container, { childList: true, subtree: true })

        return () => {
            mutations.disconnect()
            intersection.disconnect()
            timers.forEach((timer) => window.clearTimeout(timer))
            timers.clear()
            // Lo que no alcanzó a salir se vuelve a pedir si el producto aparece otra vez.
            for (const productId of queue) requestedIds.delete(productId)
            queue.length = 0
        }
    }, [businessId, client, containerRef, enabled])
}
