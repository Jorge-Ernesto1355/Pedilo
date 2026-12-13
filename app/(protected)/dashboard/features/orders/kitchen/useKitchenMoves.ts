'use client'

import { useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import { startKitchenMoves, useKitchenMovesStore, type KitchenMove } from './kitchenMoves'
import { drainKitchenMoves } from './kitchenMoveSender'

/** Si un envío quedó esperando sin hora propia (otra pestaña, orden por entrar), se revisa así. */
const IDLE_CHECK_MS = 5_000

/** Movimientos sin enviar de este usuario y negocio. */
export function useKitchenMoves(): KitchenMove[] {
    const userId = useAuthStore((state) => state.user?.id)
    const businessId = useAuthStore((state) => state.user?.businessId)
    const moves = useKitchenMovesStore((state) => state.moves)
    useEffect(() => startKitchenMoves(), [])
    return useMemo(
        () => moves.filter((move) => move.userId === userId && move.businessId === businessId),
        [businessId, moves, userId],
    )
}

/** Envía los movimientos guardados en cuanto hay conexión. Se monta en toda el área protegida. */
export function useKitchenMoveRunner() {
    const client = useQueryClient()
    const userId = useAuthStore((state) => state.user?.id)
    const businessId = useAuthStore((state) => state.user?.businessId)
    const moves = useKitchenMoves()
    const { online } = useConnectivity()
    const [tick, setTick] = useState(0)
    const pending = moves.length > 0

    useEffect(() => {
        if (!online || !pending || !userId || !businessId) return
        let cancelled = false
        let timer: ReturnType<typeof setTimeout> | undefined
        void drainKitchenMoves({ userId, businessId }, { client }).then((result) => {
            if (cancelled || result === 'done') return
            const now = Date.now()
            const nextAttempt = Math.min(
                ...useKitchenMovesStore
                    .getState()
                    .moves.filter(
                        (move) => move.userId === userId && move.businessId === businessId,
                    )
                    .map((move) => move.nextAttemptAt),
            )
            // Otra pasada seguía en curso: se revisa enseguida lo que haya quedado.
            const delay =
                result === 'busy'
                    ? 500
                    : Number.isFinite(nextAttempt)
                      ? Math.min(Math.max(nextAttempt - now, 250), IDLE_CHECK_MS)
                      : IDLE_CHECK_MS
            timer = setTimeout(() => setTick((value) => value + 1), delay)
        })
        return () => {
            cancelled = true
            if (timer) clearTimeout(timer)
        }
    }, [businessId, client, moves, online, pending, tick, userId])

    return { pending: moves.length }
}
