import type { AchievementUnit } from './achievementsApi'

const countFormat = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 })
const moneyFormat = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
})

/** "1,250 pedidos", "$4,320". */
export function formatAmount(value: number, unit: AchievementUnit | null) {
    if (unit?.kind === 'money') return moneyFormat.format(value)
    const count = countFormat.format(value)
    if (!unit) return count
    return `${count} ${value === 1 ? unit.singular : unit.plural}`
}

/** Etiqueta corta para el centro del sello: 1, 50, 2.5K, $100K, $1M. */
export function formatSealLabel(value: number, kind: AchievementUnit['kind'] | undefined) {
    const prefix = kind === 'money' ? '$' : ''
    if (value >= 1_000_000) return `${prefix}${trim(value / 1_000_000)}M`
    if (value >= 1000) return `${prefix}${trim(value / 1000)}K`
    return `${prefix}${value}`
}

function trim(value: number) {
    return Number.isInteger(value) ? String(value) : value.toFixed(1).replace(/\.0$/, '')
}

/** "Te faltan 3 pedidos", "Te faltan $1,250". */
export function formatRemaining(current: number, target: number, unit: AchievementUnit | null) {
    const remaining = Math.max(0, target - current)
    if (remaining === 0) return 'Ya casi: se registra con tu siguiente pedido'
    if (unit?.kind === 'money') return `Te faltan ${moneyFormat.format(Math.ceil(remaining))}`
    return `Te ${remaining === 1 ? 'falta' : 'faltan'} ${formatAmount(remaining, unit)}`
}

export function formatUnlockDate(
    iso: string,
    timezone?: string,
    style: 'long' | 'short' = 'short',
) {
    const options: Intl.DateTimeFormatOptions = {
        day: 'numeric',
        month: style === 'long' ? 'long' : 'short',
        year: 'numeric',
    }
    try {
        return new Intl.DateTimeFormat('es-MX', { ...options, timeZone: timezone }).format(
            new Date(iso),
        )
    } catch {
        return new Intl.DateTimeFormat('es-MX', options).format(new Date(iso))
    }
}

/** YYYY-MM-DD (día del negocio) → "17 nov 2026". Se lee como fecha, sin zona horaria. */
export function formatPeriodDate(period: string, style: 'day' | 'week' = 'day') {
    const [year, month, day] = period.split('-').map(Number)
    const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1, 12))
    const formatted = new Intl.DateTimeFormat('es-MX', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(date)
    return style === 'week' ? `semana del ${formatted}` : formatted
}

/** El "momento" de una primera vez no tiene número: el sello lleva un ícono. */
export const MOMENT_KEYS = {
    'moments.delivery': 'delivery',
    'moments.stamp': 'stamp',
    'moments.reward': 'reward',
    'moments.table': 'table',
    'moments.year': 'year',
} as const

export type MomentGlyph = (typeof MOMENT_KEYS)[keyof typeof MOMENT_KEYS]

export function momentGlyph(key: string): MomentGlyph | null {
    return (MOMENT_KEYS as Record<string, MomentGlyph>)[key] ?? null
}

export type SealView = {
    state: 'earned' | 'next' | 'locked'
    label: string
    glyph: MomentGlyph | null
    progress: number
}

/** Cómo se dibuja el sello de un logro: ganado, el siguiente de su escalera o pendiente. */
export function sealFor(
    achievement: {
        key: string
        threshold: number
        unlockedAt: string | null
        progress: { current: number; target: number } | null
    },
    unit: AchievementUnit | null,
    isNext = false,
): SealView {
    return {
        state: achievement.unlockedAt ? 'earned' : isNext ? 'next' : 'locked',
        label: formatSealLabel(achievement.threshold, unit?.kind),
        glyph: momentGlyph(achievement.key),
        progress: achievement.progress
            ? achievement.progress.current / achievement.progress.target
            : 0,
    }
}

/** Récords: ventas en pesos o número de pedidos. */
export function formatRecordValue(
    key: 'bestDaySales' | 'bestDayOrders' | 'bestWeekSales',
    value: number,
) {
    return key === 'bestDayOrders'
        ? formatAmount(value, { singular: 'pedido', plural: 'pedidos', kind: 'count' })
        : formatAmount(value, { singular: 'peso', plural: 'pesos', kind: 'money' })
}
