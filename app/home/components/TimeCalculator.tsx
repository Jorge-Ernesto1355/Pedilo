'use client'

import { Minus, Plus } from 'lucide-react'
import { useId, useState } from 'react'

// Semanas promedio en un mes (52 / 12).
const WEEKS_PER_MONTH = 52 / 12

type Field = {
    key: 'orders' | 'minutes' | 'days' | 'mistakes' | 'ticket'
    label: string
    hint: string
    min: number
    max: number
    step: number
    prefix?: string
}

// Los valores iniciales son un ejemplo para que la cuenta no salga vacía; no son cifras de
// ningún negocio real. El dueño los cambia por los suyos.
const fields: Field[] = [
    {
        key: 'orders',
        label: 'Pedidos por WhatsApp al día',
        hint: 'Los que hoy tomas en el chat.',
        min: 1,
        max: 500,
        step: 1,
    },
    {
        key: 'minutes',
        label: 'Minutos por pedido',
        hint: 'Mandar el menú, preguntar, anotar y confirmar.',
        min: 1,
        max: 60,
        step: 1,
    },
    {
        key: 'days',
        label: 'Días que abres a la semana',
        hint: 'De 1 a 7.',
        min: 1,
        max: 7,
        step: 1,
    },
    {
        key: 'mistakes',
        label: 'Pedidos que salen mal a la semana',
        hint: 'Un producto equivocado, una dirección mal anotada.',
        min: 0,
        max: 200,
        step: 1,
    },
    {
        key: 'ticket',
        label: 'Lo que cobras por pedido, en promedio',
        hint: 'En pesos.',
        min: 0,
        max: 5000,
        step: 10,
        prefix: '$',
    },
]

type Values = Record<Field['key'], number>

const example: Values = { orders: 20, minutes: 5, days: 6, mistakes: 3, ticket: 180 }

const pesos = new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    maximumFractionDigits: 0,
})

function clamp(value: number, field: Field) {
    if (!Number.isFinite(value)) return field.min
    return Math.min(field.max, Math.max(field.min, Math.round(value)))
}

function Stepper({
    field,
    value,
    onChange,
}: {
    field: Field
    value: number
    onChange: (value: number) => void
}) {
    const id = useId()
    const [draft, setDraft] = useState<string | null>(null)

    return (
        <div className="grid gap-1.5 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-6">
            <div>
                <label htmlFor={id} className="text-[15px] font-bold text-[#12234a]">
                    {field.label}
                </label>
                <p className="text-sm leading-6 text-[#65738a]">{field.hint}</p>
            </div>
            <div className="mt-1 flex h-11 w-full items-stretch overflow-hidden rounded-xl border border-[#d7e1ef] bg-white focus-within:border-[#2451c5] focus-within:ring-2 focus-within:ring-[#2451c5]/15 sm:mt-0 sm:w-40">
                <button
                    type="button"
                    aria-label={`Menos: ${field.label}`}
                    disabled={value <= field.min}
                    onClick={() => onChange(clamp(value - field.step, field))}
                    className="grid w-11 shrink-0 place-items-center text-[#2451c5] transition-colors hover:bg-[#eaf0ff] disabled:cursor-not-allowed disabled:text-[#b8c3d4] disabled:hover:bg-transparent focus-visible:bg-[#eaf0ff] focus-visible:outline-none"
                >
                    <Minus className="size-4" aria-hidden="true" />
                </button>
                <div className="flex min-w-0 flex-1 items-center justify-center border-x border-[#eef2f8]">
                    {field.prefix && (
                        <span className="font-mono text-sm text-[#65738a]" aria-hidden="true">
                            {field.prefix}
                        </span>
                    )}
                    <input
                        id={id}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={draft ?? String(value)}
                        onChange={(event) => {
                            const raw = event.target.value.replace(/[^\d]/g, '')
                            setDraft(raw)
                            if (raw !== '') onChange(clamp(Number(raw), field))
                        }}
                        onBlur={() => setDraft(null)}
                        className={`min-w-0 bg-transparent text-center font-mono text-base font-medium tabular-nums text-[#12234a] outline-none ${field.prefix ? 'w-[6ch]' : 'w-full'}`}
                    />
                </div>
                <button
                    type="button"
                    aria-label={`Más: ${field.label}`}
                    disabled={value >= field.max}
                    onClick={() => onChange(clamp(value + field.step, field))}
                    className="grid w-11 shrink-0 place-items-center text-[#2451c5] transition-colors hover:bg-[#eaf0ff] disabled:cursor-not-allowed disabled:text-[#b8c3d4] disabled:hover:bg-transparent focus-visible:bg-[#eaf0ff] focus-visible:outline-none"
                >
                    <Plus className="size-4" aria-hidden="true" />
                </button>
            </div>
        </div>
    )
}

/**
 * El dueño escribe sus propios números y ve cuánto tiempo y dinero se le va hoy en tomar
 * pedidos a mano. No mostramos promedios ni promesas: solo la cuenta de lo que él escribió.
 */
export default function TimeCalculator() {
    const [values, setValues] = useState<Values>(example)
    const isExample = (Object.keys(example) as Field['key'][]).every(
        (key) => values[key] === example[key],
    )

    const hoursPerMonth = (values.orders * values.minutes * values.days * WEEKS_PER_MONTH) / 60
    const workdays = hoursPerMonth / 8
    const lostPerMonth = values.mistakes * WEEKS_PER_MONTH * values.ticket
    const hours = Math.round(hoursPerMonth)

    return (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] lg:gap-12">
            <div>
                <div className="divide-y divide-[#eef2f8] border-y border-[#dce5f3]">
                    {fields.map((field) => (
                        <Stepper
                            key={field.key}
                            field={field}
                            value={values[field.key]}
                            onChange={(value) =>
                                setValues((current) => ({ ...current, [field.key]: value }))
                            }
                        />
                    ))}
                </div>
                <p className="mt-4 text-sm leading-6 text-[#65738a]">
                    {isExample
                        ? 'Estos números son un ejemplo. Cámbialos por los de tu negocio.'
                        : 'La cuenta usa solo los números que escribiste.'}
                </p>
            </div>

            <div
                aria-live="polite"
                className="flex flex-col rounded-3xl bg-[#12234a] p-6 text-white sm:p-9 lg:sticky lg:top-6 lg:self-start"
            >
                <p className="font-display text-[clamp(1.6rem,3.4vw,2.5rem)] font-semibold leading-[1.12] tracking-[-0.035em] text-balance">
                    Al mes pasas{' '}
                    <span className="text-[#9fb8ff]">
                        <span className="tabular-nums">{hours}</span>{' '}
                        {hours === 1 ? 'hora' : 'horas'}
                    </span>{' '}
                    tomando pedidos en el chat.
                </p>
                <p className="mt-4 text-base leading-7 text-[#c9d6f2]">
                    {workdays >= 1
                        ? `Son como ${Math.round(workdays)} ${Math.round(workdays) === 1 ? 'jornada' : 'jornadas'} de 8 horas contestando “¿qué tienen hoy?”.`
                        : 'Cada minuto que el cliente pasa esperando respuesta es un pedido que se puede ir.'}
                </p>

                <div className="mt-8 border-t border-white/15 pt-6">
                    <p className="text-lg leading-8 text-white">
                        {lostPerMonth > 0 ? (
                            <>
                                Y{' '}
                                <span className="font-bold text-[#9fb8ff] tabular-nums">
                                    {pesos.format(lostPerMonth)}
                                </span>{' '}
                                al mes en pedidos que salen mal y hay que rehacer o regalar.
                            </>
                        ) : (
                            'Sin pedidos equivocados. Que siga así cuando lleguen más.'
                        )}
                    </p>
                </div>

                <div className="mt-8 border-t border-white/15 pt-6">
                    <p className="font-bold">Con Pedilo, ese trabajo lo hace tu cliente.</p>
                    <p className="mt-2 leading-7 text-[#c9d6f2]">
                        Él elige en tu menú, quita la cebolla y pone su dirección. A ti te llega
                        el pedido ya escrito en WhatsApp: lo confirmas y lo preparas.
                    </p>
                </div>
            </div>
        </div>
    )
}
