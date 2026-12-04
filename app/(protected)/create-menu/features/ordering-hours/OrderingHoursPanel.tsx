'use client'

import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock, Plus, Power, X } from 'lucide-react'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import {
    DAY_NAMES,
    HOURS_LIMITS,
    WEEK_ORDER,
    closeOrderingNow,
    getOrderingHours,
    orderingHoursQueryKey,
    reopenOrdering,
    saveOrderingHours,
    toMinutes,
    validateWeek,
    type OrderingHours,
    type WeeklyShifts,
} from './orderingHoursApi'

const sectionClass = 'mt-5 rounded-2xl border border-[#DCE5F3] bg-white p-5 sm:p-6'
const timeInputClass =
    'h-10 w-full min-w-0 rounded-lg border border-[#D7E1EF] bg-white px-1.5 text-[13px] text-[#12234A] outline-none focus:border-[#2451C5] focus:ring-2 focus:ring-[#2451C5]/15 sm:px-2 sm:text-sm [&::-webkit-calendar-picker-indicator]:ml-0.5 [&::-webkit-calendar-picker-indicator]:w-3.5'
const secondaryButtonClass =
    'inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#D7E1EF] px-3 py-2 text-sm font-bold text-[#243556] transition hover:bg-[#F6F8FC] disabled:cursor-not-allowed disabled:opacity-50'

/** Sugerencia cuando el negocio aún no tiene horario (no se guarda hasta "Guardar"). */
function suggestedWeek(): WeeklyShifts {
    return Object.fromEntries(
        WEEK_ORDER.map((day) => [day, [{ open: '09:00', close: '22:00' }]]),
    ) as WeeklyShifts
}

function time(iso: string | null, timezone: string) {
    if (!iso) return ''
    return new Intl.DateTimeFormat('es-MX', {
        timeZone: timezone,
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
    }).format(new Date(iso))
}

function statusPill(hours: OrderingHours) {
    if (hours.manualClosed)
        return { text: 'Cerrado manualmente', tone: 'bg-[#FFF1E3] text-[#8A4205]' }
    if (hours.status.reason === 'NO_SCHEDULE')
        return { text: 'Sin horario', tone: 'bg-[#EEF3FF] text-[#1E40AF]' }
    if (hours.status.acceptingOrders)
        return { text: 'Recibiendo pedidos', tone: 'bg-[#EAF8EF] text-[#16803D]' }
    return { text: 'Cerrado', tone: 'bg-[#F1F4F9] text-[#53647D]' }
}

function statusLine(hours: OrderingHours) {
    if (hours.status.reason === 'NO_SCHEDULE')
        return 'Aún no tienes horario: los pedidos por QR se aceptan a cualquier hora.'
    if (hours.status.acceptingOrders)
        return hours.status.ordersUntil
            ? `Recibiendo pedidos por QR hasta las ${time(hours.status.ordersUntil, hours.timezone)}.`
            : 'Recibiendo pedidos por QR.'
    return `Los comensales ven: “${hours.message}”`
}

export function OrderingHoursPanel() {
    const query = useQuery({ queryKey: orderingHoursQueryKey, queryFn: getOrderingHours })
    if (query.isLoading)
        return (
            <section className={sectionClass} aria-busy="true" aria-label="Cargando horario">
                <div className="h-5 w-48 animate-pulse rounded bg-[#E8EEF6]" />
                <div className="mt-4 h-40 animate-pulse rounded-xl bg-[#F1F4F9]" />
            </section>
        )
    if (query.isError || !query.data)
        return (
            <section data-cy="ordering-hours" className={sectionClass}>
                <p role="alert" className="text-sm font-semibold text-[#B42318]">
                    No pudimos cargar el horario.
                </p>
                <button
                    type="button"
                    onClick={() => void query.refetch()}
                    className={`${secondaryButtonClass} mt-3`}
                >
                    Reintentar
                </button>
            </section>
        )
    return <OrderingHoursForm saved={query.data} />
}

function OrderingHoursForm({ saved }: { saved: OrderingHours }) {
    const client = useQueryClient()
    const [week, setWeek] = useState<WeeklyShifts>(() => saved.week ?? suggestedWeek())
    const [lastOrder, setLastOrder] = useState(String(saved.lastOrderMinutes))
    const [formError, setFormError] = useState<string | null>(null)
    const [notice, setNotice] = useState('')
    const [confirmClose, setConfirmClose] = useState(false)

    const onSaved = (hours: OrderingHours) => client.setQueryData(orderingHoursQueryKey, hours)
    const errorText = (error: unknown) => getUserFriendlyError(normalizeApiError(error)).description
    const save = useMutation({ mutationFn: saveOrderingHours, onSuccess: onSaved })
    const close = useMutation({ mutationFn: closeOrderingNow, onSuccess: onSaved })
    const reopen = useMutation({ mutationFn: reopenOrdering, onSuccess: onSaved })
    const pill = statusPill(saved)

    function updateDay(day: (typeof WEEK_ORDER)[number], shifts: WeeklyShifts[typeof day]) {
        setWeek((current) => ({ ...current, [day]: shifts }))
        setNotice('')
    }

    function submit(event: FormEvent) {
        event.preventDefault()
        const minutes = Number(lastOrder)
        const { min, max } = HOURS_LIMITS.lastOrderMinutes
        const error =
            validateWeek(week) ??
            (!Number.isInteger(minutes) || minutes < min || minutes > max
                ? `Los minutos antes del cierre van de ${min} a ${max}.`
                : null)
        setFormError(error)
        if (error) return
        save.mutate(
            { week, lastOrderMinutes: minutes },
            { onSuccess: () => setNotice('Horario guardado.') },
        )
    }

    return (
        <section
            data-cy="ordering-hours"
            aria-labelledby="ordering-hours-title"
            className={sectionClass}
        >
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h2
                        id="ordering-hours-title"
                        className="flex items-center gap-2 text-base font-bold text-[#12234A]"
                    >
                        <Clock aria-hidden="true" className="size-5 text-[#2451C5]" /> Horario para
                        pedidos por QR
                    </h2>
                    <p className="mt-1 text-sm text-[#65738A]">
                        Fuera de este horario la página de la mesa muestra el menú, pero no deja
                        pedir, llamar al mesero ni cambiarse de mesa.
                    </p>
                </div>
                <span
                    data-cy="ordering-hours-status"
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${pill.tone}`}
                >
                    {pill.text}
                </span>
            </div>

            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-[#E3E9F1] bg-[#F8FAFD] p-4 sm:flex-row sm:items-center sm:justify-between">
                <p data-cy="ordering-hours-status-line" className="text-sm text-[#243556]">
                    {statusLine(saved)}
                </p>
                {saved.manualClosed ? (
                    <button
                        type="button"
                        data-cy="ordering-hours-reopen"
                        disabled={reopen.isPending}
                        onClick={() => reopen.mutate()}
                        className={`${secondaryButtonClass} shrink-0`}
                    >
                        <Power className="size-4 text-[#16803D]" /> Reabrir ahora
                    </button>
                ) : confirmClose ? (
                    <div className="flex shrink-0 flex-wrap gap-2">
                        <button
                            type="button"
                            data-cy="ordering-hours-close-confirm"
                            disabled={close.isPending}
                            onClick={() =>
                                close.mutate(undefined, { onSettled: () => setConfirmClose(false) })
                            }
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#B42318] px-3 text-sm font-bold text-white disabled:opacity-60"
                        >
                            Sí, cerrar ahora
                        </button>
                        <button
                            type="button"
                            onClick={() => setConfirmClose(false)}
                            className={secondaryButtonClass}
                        >
                            Cancelar
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        data-cy="ordering-hours-close"
                        onClick={() => setConfirmClose(true)}
                        className={`${secondaryButtonClass} shrink-0`}
                    >
                        <Power className="size-4 text-[#B42318]" /> Cerrar ahora
                    </button>
                )}
            </div>
            {confirmClose && (
                <p className="mt-2 text-sm text-[#8A4B00]">
                    Se dejan de aceptar pedidos por QR de inmediato, hasta tu siguiente turno.
                    Puedes reabrir cuando quieras. Lo que ya está aceptado sigue su curso.
                </p>
            )}
            {(close.error || reopen.error) && (
                <p role="alert" className="mt-2 text-sm text-[#B42318]">
                    {errorText(close.error ?? reopen.error)}
                </p>
            )}

            <form className="mt-5 space-y-4" onSubmit={submit} noValidate>
                {saved.week === null && (
                    <p className="rounded-xl bg-[#EEF3FF] px-3 py-2 text-sm text-[#1E40AF]">
                        Te sugerimos este horario. No se aplica hasta que lo guardes.
                    </p>
                )}
                <ul className="divide-y divide-[#EDF2F8] rounded-xl border border-[#E3E9F1]">
                    {WEEK_ORDER.map((day) => {
                        const shifts = week[day]
                        const open = shifts.length > 0
                        return (
                            <li
                                key={day}
                                data-cy="ordering-hours-day"
                                data-day={day}
                                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-start sm:gap-4"
                            >
                                <label className="flex w-36 shrink-0 items-center gap-2 pt-2 text-sm font-semibold text-[#243556]">
                                    <input
                                        type="checkbox"
                                        data-cy="ordering-hours-day-open"
                                        checked={open}
                                        onChange={(event) =>
                                            updateDay(
                                                day,
                                                event.target.checked
                                                    ? [{ open: '09:00', close: '18:00' }]
                                                    : [],
                                            )
                                        }
                                        className="size-4"
                                    />
                                    {DAY_NAMES[day]}
                                </label>
                                {open ? (
                                    <div className="min-w-0 flex-1 space-y-2">
                                        {shifts.map((shift, index) => {
                                            const opens = toMinutes(shift.open)
                                            const closes = toMinutes(shift.close)
                                            const overnight =
                                                opens !== null && closes !== null && closes < opens
                                            return (
                                                <div
                                                    key={index}
                                                    data-cy="ordering-hours-shift"
                                                    className="grid max-w-sm grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_2rem] items-center gap-1.5 sm:gap-2"
                                                >
                                                    <input
                                                        type="time"
                                                        aria-label={`${DAY_NAMES[day]}: abre`}
                                                        data-cy="ordering-hours-open"
                                                        value={shift.open}
                                                        onChange={(event) =>
                                                            updateDay(
                                                                day,
                                                                shifts.map((item, position) =>
                                                                    position === index
                                                                        ? {
                                                                              ...item,
                                                                              open: event.target
                                                                                  .value,
                                                                          }
                                                                        : item,
                                                                ),
                                                            )
                                                        }
                                                        className={timeInputClass}
                                                    />
                                                    <span className="text-xs text-[#8996A9]">
                                                        a
                                                    </span>
                                                    <input
                                                        type="time"
                                                        aria-label={`${DAY_NAMES[day]}: cierra`}
                                                        data-cy="ordering-hours-close-time"
                                                        value={shift.close}
                                                        onChange={(event) =>
                                                            updateDay(
                                                                day,
                                                                shifts.map((item, position) =>
                                                                    position === index
                                                                        ? {
                                                                              ...item,
                                                                              close: event.target
                                                                                  .value,
                                                                          }
                                                                        : item,
                                                                ),
                                                            )
                                                        }
                                                        className={timeInputClass}
                                                    />
                                                    {shifts.length > 1 && (
                                                        <button
                                                            data-tooltip="Quita este turno del día"
                                                            type="button"
                                                            aria-label={`Quitar turno de ${DAY_NAMES[day]}`}
                                                            onClick={() =>
                                                                updateDay(
                                                                    day,
                                                                    shifts.filter(
                                                                        (_, position) =>
                                                                            position !== index,
                                                                    ),
                                                                )
                                                            }
                                                            className="grid size-8 place-items-center rounded-lg text-[#8996A9] hover:bg-[#F2F5FA]"
                                                        >
                                                            <X className="size-4" />
                                                        </button>
                                                    )}
                                                    {shifts.length === 1 && (
                                                        <span aria-hidden="true" />
                                                    )}
                                                    {overnight && (
                                                        <span
                                                            data-cy="ordering-hours-overnight"
                                                            className="col-span-4 -mt-1 text-xs font-semibold text-[#53647D]"
                                                        >
                                                            cierra al día siguiente
                                                        </span>
                                                    )}
                                                </div>
                                            )
                                        })}
                                        {shifts.length < HOURS_LIMITS.maxShiftsPerDay && (
                                            <button
                                                type="button"
                                                data-cy="ordering-hours-add-shift"
                                                onClick={() =>
                                                    updateDay(day, [
                                                        ...shifts,
                                                        { open: '18:00', close: '23:00' },
                                                    ])
                                                }
                                                className="inline-flex items-center gap-1 text-xs font-bold text-[#2451C5]"
                                            >
                                                <Plus className="size-3.5" /> Agregar turno
                                            </button>
                                        )}
                                    </div>
                                ) : (
                                    <p className="pt-2 text-sm text-[#8996A9]">Cerrado</p>
                                )}
                            </li>
                        )
                    })}
                </ul>

                <label className="flex flex-wrap items-center gap-2 text-sm text-[#243556]">
                    Dejar de aceptar pedidos
                    <input
                        type="number"
                        inputMode="numeric"
                        min={HOURS_LIMITS.lastOrderMinutes.min}
                        max={HOURS_LIMITS.lastOrderMinutes.max}
                        step={5}
                        data-cy="ordering-hours-last-order"
                        value={lastOrder}
                        onChange={(event) => {
                            setLastOrder(event.target.value)
                            setNotice('')
                        }}
                        className={`${timeInputClass} w-20 text-center`}
                    />
                    minutos antes del cierre
                </label>
                <p className="text-xs text-[#8996A9]">
                    Zona horaria del restaurante: {saved.timezone}
                </p>

                {(formError || save.error) && (
                    <p
                        role="alert"
                        data-cy="ordering-hours-error"
                        className="rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                    >
                        {formError ?? errorText(save.error)}
                    </p>
                )}
                {notice && (
                    <p
                        role="status"
                        data-cy="ordering-hours-saved"
                        className="text-sm font-semibold text-[#16803D]"
                    >
                        {notice}
                    </p>
                )}
                <button
                    type="submit"
                    data-cy="ordering-hours-save"
                    disabled={save.isPending}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1E40AF] px-5 text-sm font-bold text-white transition hover:bg-[#183991] disabled:cursor-wait disabled:opacity-60"
                >
                    {save.isPending ? 'Guardando…' : 'Guardar horario'}
                </button>
            </form>
        </section>
    )
}
