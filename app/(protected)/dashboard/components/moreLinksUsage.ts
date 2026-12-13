'use client'

import { useEffect, useRef } from 'react'
import { useAuthStore } from '@/store/authStore'

/**
 * Orden del menú "Más" según el uso en ESTE dispositivo: lo que más se visita sube y lo que no
 * se usa baja. Cada visita suma 1 y lo acumulado pierde la mitad de su peso cada
 * `HALF_LIFE_MS`, así lo de las últimas semanas pesa más que lo de hace meses. Sin datos (o
 * con datos dañados) se respeta el orden por defecto, que también decide los empates.
 */
const USAGE_PREFIX = 'pedilo:more-usage:v1:'
export const MORE_USAGE_HALF_LIFE_MS = 30 * 24 * 60 * 60 * 1000

type UsageEntry = { score: number; at: number }
export type MoreUsage = Record<string, UsageEntry>

export function moreUsageKey(
    userId: string | undefined,
    businessId: string | null | undefined,
): string | null {
    if (!userId || !businessId) return null
    return `${USAGE_PREFIX}${userId}:${businessId}`
}

function isEntry(value: unknown): value is UsageEntry {
    if (!value || typeof value !== 'object') return false
    const { score, at } = value as Record<string, unknown>
    return (
        typeof score === 'number' &&
        Number.isFinite(score) &&
        score >= 0 &&
        typeof at === 'number' &&
        Number.isFinite(at)
    )
}

export function loadMoreUsage(key: string | null): MoreUsage {
    if (!key) return {}
    try {
        const raw = window.localStorage.getItem(key)
        if (!raw) return {}
        const parsed: unknown = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return {}
        return Object.fromEntries(Object.entries(parsed).filter(([, entry]) => isEntry(entry)))
    } catch {
        return {}
    }
}

/** Peso actual de una sección: lo acumulado, reducido por el tiempo desde la última visita. */
export function decayedScore(entry: UsageEntry | undefined, now: number): number {
    if (!entry) return 0
    const elapsed = Math.max(0, now - entry.at)
    return entry.score * 0.5 ** (elapsed / MORE_USAGE_HALF_LIFE_MS)
}

export function addVisit(usage: MoreUsage, href: string, now: number): MoreUsage {
    return { ...usage, [href]: { score: decayedScore(usage[href], now) + 1, at: now } }
}

export function recordMoreVisit(key: string | null, href: string, now = Date.now()) {
    if (!key) return
    try {
        window.localStorage.setItem(key, JSON.stringify(addVisit(loadMoreUsage(key), href, now)))
    } catch {
        // Sin almacenamiento (modo privado, cuota llena) el menú se queda en su orden normal.
    }
}

/** Más usado primero; en empate, el orden por defecto. No cambia la lista original. */
export function rankMoreLinks<Link extends { href: string }>(
    links: readonly Link[],
    usage: MoreUsage,
    now: number,
): Link[] {
    return links
        .map((link, index) => ({ link, index, score: decayedScore(usage[link.href], now) }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map(({ link }) => link)
}

export function useMoreUsageKey() {
    const userId = useAuthStore((state) => state.user?.id)
    const businessId = useAuthStore((state) => state.user?.businessId)
    return moreUsageKey(userId, businessId)
}

/**
 * Cuenta una visita cada vez que se ENTRA a una sección de "Más", llegue desde el menú, desde
 * otro enlace o con la URL directa. Moverse dentro de la misma sección no suma otra.
 */
export function useTrackMoreVisits(pathname: string, links: readonly { href: string }[]) {
    const key = useMoreUsageKey()
    const lastSection = useRef<string | null>(null)
    useEffect(() => {
        const section = links.find((link) => pathname.startsWith(link.href))?.href ?? null
        if (section === lastSection.current) return
        lastSection.current = section
        if (section) recordMoreVisit(key, section)
    }, [key, links, pathname])
}
