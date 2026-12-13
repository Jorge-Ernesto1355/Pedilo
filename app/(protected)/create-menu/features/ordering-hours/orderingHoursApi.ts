import { apiClient } from '@/src/lib/api/client'

export const WEEK_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const
export type DayKey = (typeof WEEK_ORDER)[number]
export type Shift = { open: string; close: string }
export type WeeklyShifts = Record<DayKey, Shift[]>

export const DAY_NAMES: Record<DayKey, string> = {
    mon: 'Lunes',
    tue: 'Martes',
    wed: 'Miércoles',
    thu: 'Jueves',
    fri: 'Viernes',
    sat: 'Sábado',
    sun: 'Domingo',
}

/** Límites del backend (src/modules/hours/domain/openingHours.ts). */
export const HOURS_LIMITS = { maxShiftsPerDay: 3, lastOrderMinutes: { min: 0, max: 240 } } as const

export type OrderingReason =
    'OPEN' | 'NO_SCHEDULE' | 'MANUAL_CLOSED' | 'OUTSIDE_HOURS' | 'LAST_ORDER_PASSED'

export type OrderingHours = {
    timezone: string
    /** null = sin horario configurado (se aceptan pedidos siempre). */
    week: WeeklyShifts | null
    lastOrderMinutes: number
    manualClosed: boolean
    closedUntil: string | null
    status: {
        open: boolean
        acceptingOrders: boolean
        reason: OrderingReason
        closesAt: string | null
        ordersUntil: string | null
        nextOpenAt: string | null
    }
    /** Aviso que ve el comensal cuando no se aceptan pedidos. */
    message: string | null
    /**
     * Switch del menú público (junto a "Copiar enlace"). false = el menú se ve pero no acepta
     * pedidos; las mesas no cambian. Opcional: servidores previos no lo mandan (= activo).
     */
    publicMenuEnabled?: boolean
}

export const orderingHoursQueryKey = ['ordering-hours'] as const

export async function getOrderingHours() {
    return (await apiClient.get<{ hours: OrderingHours }>('/businesses/ordering-hours')).data.hours
}

export async function saveOrderingHours(input: { week: WeeklyShifts; lastOrderMinutes: number }) {
    return (await apiClient.put<{ hours: OrderingHours }>('/businesses/ordering-hours', input)).data
        .hours
}

export async function closeOrderingNow() {
    return (await apiClient.post<{ hours: OrderingHours }>('/businesses/ordering-hours/close-now'))
        .data.hours
}

export async function setPublicMenuEnabled(enabled: boolean) {
    return (
        await apiClient.put<{ hours: OrderingHours }>('/businesses/ordering-hours/public-menu', {
            enabled,
        })
    ).data.hours
}

export async function reopenOrdering() {
    return (await apiClient.post<{ hours: OrderingHours }>('/businesses/ordering-hours/reopen'))
        .data.hours
}

/** "18:00" → minutos; null si no es válido. */
export function toMinutes(value: string) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
    return match ? Number(match[1]) * 60 + Number(match[2]) : null
}

/** Mismas reglas que el servidor: horas válidas, distintas y turnos sin encimarse. */
export function validateWeek(week: WeeklyShifts): string | null {
    for (const day of WEEK_ORDER) {
        const ranges: [number, number][] = []
        for (const shift of week[day]) {
            const open = toMinutes(shift.open)
            const close = toMinutes(shift.close)
            if (open === null || close === null) return `${DAY_NAMES[day]}: revisa las horas.`
            if (open === close)
                return `${DAY_NAMES[day]}: la hora de cierre debe ser distinta a la de apertura.`
            ranges.push([open, close > open ? close : close + 1440])
        }
        ranges.sort((a, b) => a[0] - b[0])
        for (let index = 1; index < ranges.length; index += 1)
            if (ranges[index]![0] < ranges[index - 1]![1])
                return `${DAY_NAMES[day]}: los turnos se enciman.`
    }
    return null
}
