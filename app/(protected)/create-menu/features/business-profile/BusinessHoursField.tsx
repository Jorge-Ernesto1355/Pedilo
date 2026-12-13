'use client'

import { useState } from 'react'
import { Clock } from 'lucide-react'
import { Chips } from '@/app/components/ui/chips/Chips'
import { useFormContext, useWatch } from 'react-hook-form'
import type { BusinessProfileValues } from './businessProfile.schema'
import { formatTime12, parseTime, TimeWheelPicker } from './TimeWheelPicker'

const HOUR_PRESETS = [
    { label: 'Mañana · 8 a 2', open: '08:00', close: '14:00' },
    { label: 'Día · 9 a 6', open: '09:00', close: '18:00' },
    { label: 'Tarde-noche · 5 a 11', open: '17:00', close: '23:00' },
] as const

function formatDuration(open: string, close: string) {
    const toMinutes = (value: string) => {
        const [hour, minute] = value.split(':').map(Number)
        return hour * 60 + minute
    }
    const total = toMinutes(close) - toMinutes(open)
    const hours = Math.floor(total / 60)
    const minutes = total % 60
    const hoursText = hours ? `${hours} ${hours === 1 ? 'hora' : 'horas'}` : ''
    const minutesText = minutes ? `${minutes} min` : ''
    return [hoursText, minutesText].filter(Boolean).join(' ')
}

function TimeCard({
    id,
    label,
    value,
    active,
    invalid,
    onSelect,
}: {
    id: string
    label: string
    value: string
    active: boolean
    invalid: boolean
    onSelect: () => void
}) {
    const { hour, minute, period } = parseTime(value)
    return (
        <button
            id={id}
            type="button"
            aria-pressed={active}
            data-value={value}
            onClick={onSelect}
            className={`rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15 ${
                invalid
                    ? 'border-[#E8A39C] bg-[#FFF8F7]'
                    : active
                      ? 'border-[#2451C5] bg-[#F4F7FF]'
                      : 'border-[#D7E1EF] bg-white hover:border-[#B9CDFD]'
            }`}
        >
            <span
                className={`block text-xs font-semibold ${active ? 'text-[#2451C5]' : 'text-[#65738A]'}`}
            >
                {label}
            </span>
            <span className="mt-1 flex items-baseline gap-1.5 text-[#12234A]">
                <span className="font-display text-3xl font-bold tabular-nums tracking-[-.03em]">
                    {hour}:{String(minute).padStart(2, '0')}
                </span>
                <span className="text-sm font-bold">{period === 'am' ? 'a. m.' : 'p. m.'}</span>
            </span>
        </button>
    )
}

export function BusinessHoursField() {
    const [editing, setEditing] = useState<'open' | 'close'>('open')
    const {
        control,
        setValue,
        setError,
        clearErrors,
        formState: { errors },
    } = useFormContext<BusinessProfileValues>()
    const hours = useWatch({ control, name: 'businessHours' })
    const days = hours?.days ?? []
    const openTime = hours?.openTime ?? ''
    const closeTime = hours?.closeTime ?? ''

    function setTime(field: 'openTime' | 'closeTime', value: string) {
        setValue(`businessHours.${field}`, value, { shouldDirty: true, shouldValidate: true })
    }

    function applyPreset(open: string, close: string) {
        const options = { shouldDirty: true, shouldValidate: true }
        setValue('businessHours.openTime', open, options)
        setValue('businessHours.closeTime', close, options)
    }

    function toggleDay(index: number) {
        const day = hours?.days[index]
        if (!day) return

        const enabledDays = hours.days.filter((item) => item.enabled)
        if (day.enabled && enabledDays.length === 1) {
            setError('businessHours.days', {
                type: 'manual',
                message: 'Selecciona al menos un día.',
            })
            return
        }

        clearErrors('businessHours.days')
        setValue(`businessHours.days.${index}.enabled`, !day.enabled, {
            shouldDirty: true,
            shouldValidate: true,
        })
    }

    return (
        <section
            id="business-hours"
            tabIndex={-1}
            aria-label="Horario de atención"
            className="scroll-mt-24 border-t border-[#E3EAF4] pt-6 outline-none"
        >
            <div className="mb-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-[#243556]">
                    <Clock className="size-4 text-[#2451C5]" /> Horario de atención
                </p>
                <p className="mt-1 text-xs leading-5 text-[#8996A9]">
                    Tus clientes verán cuándo pueden hacer pedidos.
                </p>
            </div>
            <Chips
                label="Días abiertos"
                size="sm"
                columns
                className="mb-4"
                options={days.map((day) => ({ value: day.key, label: day.label }))}
                value={days.filter((day) => day.enabled).map((day) => day.key)}
                onChange={(_, key) => toggleDay(days.findIndex((day) => day.key === key))}
            />
            {errors.businessHours?.days && (
                <p role="alert" className="mb-3 text-xs text-[#B42318]">
                    {errors.businessHours.days.message}
                </p>
            )}
            <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#65738A]">Atajos:</span>
                {HOUR_PRESETS.map((preset) => {
                    const active = openTime === preset.open && closeTime === preset.close
                    return (
                        <button
                            key={preset.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() => applyPreset(preset.open, preset.close)}
                            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                                active
                                    ? 'border-[#2451C5] bg-[#EEF3FF] text-[#1E40AF]'
                                    : 'border-[#D7E1EF] bg-white text-[#53647D] hover:border-[#B9CDFD] hover:text-[#2451C5]'
                            }`}
                        >
                            {preset.label}
                        </button>
                    )
                })}
            </div>
            <div className="grid grid-cols-2 gap-3">
                <TimeCard
                    id="open-time"
                    label="Abre"
                    value={openTime}
                    active={editing === 'open'}
                    invalid={false}
                    onSelect={() => setEditing('open')}
                />
                <TimeCard
                    id="close-time"
                    label="Cierra"
                    value={closeTime}
                    active={editing === 'close'}
                    invalid={Boolean(errors.businessHours?.closeTime)}
                    onSelect={() => setEditing('close')}
                />
            </div>
            <div className="mt-3">
                <p className="mb-2 text-xs font-semibold text-[#65738A]">
                    {editing === 'open' ? 'Hora en que abres' : 'Hora en que cierras'}
                    <span className="font-normal text-[#8996A9]">
                        {' '}
                        · desliza o toca la hora, los minutos y a. m./p. m.
                    </span>
                </p>
                <TimeWheelPicker
                    key={editing}
                    label={editing === 'open' ? 'Abre' : 'Cierra'}
                    dataCy={editing === 'open' ? 'open-time-wheel' : 'close-time-wheel'}
                    value={editing === 'open' ? openTime : closeTime}
                    onChange={(value) =>
                        setTime(editing === 'open' ? 'openTime' : 'closeTime', value)
                    }
                />
            </div>
            {errors.businessHours?.closeTime ? (
                <p role="alert" className="mt-2 text-xs text-[#B42318]">
                    {errors.businessHours.closeTime.message} Si cierras en la madrugada, elige 11:55
                    p. m. como cierre.
                </p>
            ) : openTime && closeTime && openTime < closeTime ? (
                <p className="mt-2 text-xs leading-5 text-[#53647D]">
                    Abierto de{' '}
                    <strong className="font-semibold text-[#243556]">
                        {formatTime12(openTime)}
                    </strong>{' '}
                    a{' '}
                    <strong className="font-semibold text-[#243556]">
                        {formatTime12(closeTime)}
                    </strong>{' '}
                    <span className="text-[#8996A9]">({formatDuration(openTime, closeTime)})</span>
                </p>
            ) : null}
            <p className="mt-1 text-xs leading-5 text-[#8996A9]">
                Las horas usan a. m. (mañana) y p. m. (tarde y noche): 5:00 p. m. son las 17:00.
            </p>
        </section>
    )
}
