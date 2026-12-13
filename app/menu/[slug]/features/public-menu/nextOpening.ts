function startOfDay(date: Date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

/**
 * "Abrimos hoy a las 6:00 p.m.", "mañana", "el sábado" o "el 24 de diciembre", en la hora del
 * dispositivo del cliente. null si no hay fecha (o no es válida).
 */
export function formatNextOpening(nextOpenAt: string | null | undefined, now = new Date()) {
    if (!nextOpenAt) return null
    const opening = new Date(nextOpenAt)
    if (Number.isNaN(opening.getTime())) return null

    const time = new Intl.DateTimeFormat('es-MX', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    }).format(opening)
    // "a la 1:00", "a las 6:00".
    const at = `${opening.getHours() % 12 === 1 ? 'a la' : 'a las'} ${time}`
    const days = Math.round((startOfDay(opening) - startOfDay(now)) / 86_400_000)

    if (days <= 0) return `Abrimos hoy ${at}`
    if (days === 1) return `Abrimos mañana ${at}`
    if (days < 7) {
        const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'long' }).format(opening)
        return `Abrimos el ${weekday} ${at}`
    }
    const date = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long' }).format(opening)
    return `Abrimos el ${date} ${at}`
}
