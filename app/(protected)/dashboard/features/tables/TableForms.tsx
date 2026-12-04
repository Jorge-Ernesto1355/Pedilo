'use client'

import { useState, type FormEvent } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Modal } from '@/app/components/ui/Modal'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { TABLE_LIMITS, formatCapacity, type DiningTable } from './tablesApi'
import { useTableMutations } from './useTables'

const inputClass =
    'h-11 w-full rounded-xl border border-[#C9D7EA] bg-white px-3 text-sm font-semibold text-[#10224A] outline-none transition focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10 aria-[invalid=true]:border-[#E5A39B]'
const labelClass = 'mb-1.5 block text-xs font-semibold text-[#65738A]'
const primaryButton =
    'inline-flex flex-1 items-center justify-center rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] disabled:cursor-wait disabled:opacity-60'
const secondaryButton =
    'inline-flex items-center justify-center rounded-xl border border-[#C9D7EA] px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-50'

function parseWhole(value: string) {
    return /^\d+$/.test(value.trim()) ? Number(value) : NaN
}

function inRange(value: number, range: { min: number; max: number }) {
    return Number.isInteger(value) && value >= range.min && value <= range.max
}

function errorText(error: unknown, title: string) {
    return getUserFriendlyError(normalizeApiError(error), { fallback: { title } }).description
}

/** Capacidad con botones grandes: se usa de pie, con el celular en una mano. */
export function CapacityField({
    id,
    value,
    onChange,
    invalid,
}: {
    id: string
    value: string
    onChange: (value: string) => void
    invalid?: boolean
}) {
    const numeric = parseWhole(value)
    const { min, max } = TABLE_LIMITS.capacity
    const step = (delta: number) => {
        const base = Number.isNaN(numeric) ? TABLE_LIMITS.defaultCapacity : numeric
        onChange(String(Math.min(max, Math.max(min, base + delta))))
    }
    return (
        <div className="flex items-center gap-2">
            <button
                data-tooltip="Resta una persona a la capacidad"
                type="button"
                aria-label="Una persona menos"
                disabled={!Number.isNaN(numeric) && numeric <= min}
                onClick={() => step(-1)}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#C9D7EA] text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-40"
            >
                <Minus className="size-4" />
            </button>
            <input
                id={id}
                data-testid="table-capacity-input"
                inputMode="numeric"
                value={value}
                aria-invalid={invalid}
                onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, '').slice(0, 2))}
                className={`${inputClass} text-center`}
            />
            <button
                data-tooltip="Suma una persona a la capacidad"
                type="button"
                aria-label="Una persona más"
                disabled={!Number.isNaN(numeric) && numeric >= max}
                onClick={() => step(1)}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#C9D7EA] text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-40"
            >
                <Plus className="size-4" />
            </button>
        </div>
    )
}

const capacityHint = `De ${TABLE_LIMITS.capacity.min} a ${TABLE_LIMITS.capacity.max} personas.`
const numberHint = `De ${TABLE_LIMITS.number.min} a ${TABLE_LIMITS.number.max}.`

/** Crear (sin `table`) o editar una mesa. */
export function TableFormModal({
    open,
    table,
    suggestedNumber,
    onClose,
    onSaved,
}: {
    open: boolean
    table: DiningTable | null
    suggestedNumber: number
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const { create, update } = useTableMutations()
    const [number, setNumber] = useState('')
    const [capacity, setCapacity] = useState('')
    const [submitted, setSubmitted] = useState(false)
    const [openedFor, setOpenedFor] = useState<string | null>(null)

    // Al abrir, carga los valores de la mesa o los sugeridos (ajuste durante el render).
    const openKey = open ? (table?.id ?? `new-${suggestedNumber}`) : null
    if (openKey !== openedFor) {
        setOpenedFor(openKey)
        if (openKey) {
            setNumber(String(table?.number ?? suggestedNumber))
            setCapacity(String(table?.capacity ?? TABLE_LIMITS.defaultCapacity))
            setSubmitted(false)
            create.reset()
            update.reset()
        }
    }

    const mutation = table ? update : create
    const numberValue = parseWhole(number)
    const capacityValue = parseWhole(capacity)
    const numberValid = inRange(numberValue, TABLE_LIMITS.number)
    const capacityValid = inRange(capacityValue, TABLE_LIMITS.capacity)

    function submit(event: FormEvent) {
        event.preventDefault()
        setSubmitted(true)
        if (!numberValid || !capacityValid || mutation.isPending) return
        if (table) {
            const patch = {
                ...(numberValue !== table.number ? { number: numberValue } : {}),
                ...(capacityValue !== table.capacity ? { capacity: capacityValue } : {}),
            }
            if (!Object.keys(patch).length) return onClose()
            update.mutate(
                { id: table.id, patch },
                { onSuccess: (saved) => onSaved(`Mesa ${saved.number} actualizada.`) },
            )
        } else {
            create.mutate(
                { number: numberValue, capacity: capacityValue },
                { onSuccess: (saved) => onSaved(`Mesa ${saved.number} agregada.`) },
            )
        }
    }

    return (
        <Modal
            open={open}
            onClose={onClose}
            closeDisabled={mutation.isPending}
            title={table ? `Editar mesa ${table.number}` : 'Agregar mesa'}
            description="La capacidad es el número de sillas. La usamos para avisarte si un grupo no cabe."
            testId="table-form-modal"
            footer={
                <div className="flex w-full gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={mutation.isPending}
                        className={secondaryButton}
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        form="table-form"
                        data-testid="table-form-submit"
                        disabled={mutation.isPending}
                        className={primaryButton}
                    >
                        {mutation.isPending
                            ? 'Guardando…'
                            : table
                              ? 'Guardar cambios'
                              : 'Agregar mesa'}
                    </button>
                </div>
            }
        >
            <form id="table-form" onSubmit={submit} noValidate className="space-y-4">
                <div>
                    <label htmlFor="table-number" className={labelClass}>
                        Número de mesa
                    </label>
                    <input
                        id="table-number"
                        data-testid="table-number-input"
                        inputMode="numeric"
                        value={number}
                        aria-invalid={submitted && !numberValid}
                        onChange={(event) =>
                            setNumber(event.target.value.replace(/[^\d]/g, '').slice(0, 3))
                        }
                        className={inputClass}
                    />
                    <p
                        className={`mt-1 text-xs ${submitted && !numberValid ? 'text-[#B42318]' : 'text-[#8996A9]'}`}
                    >
                        {numberHint}
                    </p>
                </div>
                <div>
                    <label htmlFor="table-capacity" className={labelClass}>
                        Capacidad (personas)
                    </label>
                    <CapacityField
                        id="table-capacity"
                        value={capacity}
                        onChange={setCapacity}
                        invalid={submitted && !capacityValid}
                    />
                    <p
                        className={`mt-1 text-xs ${submitted && !capacityValid ? 'text-[#B42318]' : 'text-[#8996A9]'}`}
                    >
                        {capacityHint}
                    </p>
                </div>
                {mutation.error && (
                    <p
                        role="alert"
                        data-testid="table-form-error"
                        className="rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                    >
                        {errorText(mutation.error, 'No se pudo guardar la mesa')}
                    </p>
                )}
            </form>
        </Modal>
    )
}

/** Crear varias mesas consecutivas con la misma capacidad (editable después una por una). */
export function TablesBatchModal({
    open,
    suggestedFrom,
    room,
    onClose,
    onSaved,
}: {
    open: boolean
    suggestedFrom: number
    /** Mesas que todavía caben antes del máximo de mesas activas. */
    room: number
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const { createBatch } = useTableMutations()
    const [from, setFrom] = useState('')
    const [to, setTo] = useState('')
    const [capacity, setCapacity] = useState('')
    const [submitted, setSubmitted] = useState(false)
    const [wasOpen, setWasOpen] = useState(false)

    if (open !== wasOpen) {
        setWasOpen(open)
        if (open) {
            setFrom(String(suggestedFrom))
            // Sugiere hasta 10 mesas, sin pasar del máximo de mesas activas.
            const count = Math.max(1, Math.min(10, room, TABLE_LIMITS.maxBatch))
            setTo(String(Math.min(TABLE_LIMITS.number.max, suggestedFrom + count - 1)))
            setCapacity(String(TABLE_LIMITS.defaultCapacity))
            setSubmitted(false)
            createBatch.reset()
        }
    }

    const fromValue = parseWhole(from)
    const toValue = parseWhole(to)
    const capacityValue = parseWhole(capacity)
    const rangeValid =
        inRange(fromValue, TABLE_LIMITS.number) &&
        inRange(toValue, TABLE_LIMITS.number) &&
        toValue >= fromValue &&
        toValue - fromValue + 1 <= TABLE_LIMITS.maxBatch
    const capacityValid = inRange(capacityValue, TABLE_LIMITS.capacity)
    const count = rangeValid ? toValue - fromValue + 1 : 0

    function submit(event: FormEvent) {
        event.preventDefault()
        setSubmitted(true)
        if (!rangeValid || !capacityValid || createBatch.isPending) return
        createBatch.mutate(
            { from: fromValue, to: toValue, capacity: capacityValue },
            {
                onSuccess: (tables) =>
                    onSaved(
                        `${tables.length} ${tables.length === 1 ? 'mesa agregada' : 'mesas agregadas'}.`,
                    ),
            },
        )
    }

    return (
        <Modal
            open={open}
            onClose={onClose}
            closeDisabled={createBatch.isPending}
            title="Agregar varias mesas"
            description="Crea mesas con números seguidos. Después puedes cambiar la capacidad de cada una."
            testId="tables-batch-modal"
            footer={
                <div className="flex w-full gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={createBatch.isPending}
                        className={secondaryButton}
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        form="tables-batch-form"
                        data-testid="tables-batch-submit"
                        disabled={createBatch.isPending}
                        className={primaryButton}
                    >
                        {createBatch.isPending
                            ? 'Creando…'
                            : count > 0
                              ? `Crear ${count} ${count === 1 ? 'mesa' : 'mesas'}`
                              : 'Crear mesas'}
                    </button>
                </div>
            }
        >
            <form id="tables-batch-form" onSubmit={submit} noValidate className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label htmlFor="tables-batch-from" className={labelClass}>
                            Desde la mesa
                        </label>
                        <input
                            id="tables-batch-from"
                            data-testid="tables-batch-from"
                            inputMode="numeric"
                            value={from}
                            aria-invalid={submitted && !rangeValid}
                            onChange={(event) =>
                                setFrom(event.target.value.replace(/[^\d]/g, '').slice(0, 3))
                            }
                            className={inputClass}
                        />
                    </div>
                    <div>
                        <label htmlFor="tables-batch-to" className={labelClass}>
                            Hasta la mesa
                        </label>
                        <input
                            id="tables-batch-to"
                            data-testid="tables-batch-to"
                            inputMode="numeric"
                            value={to}
                            aria-invalid={submitted && !rangeValid}
                            onChange={(event) =>
                                setTo(event.target.value.replace(/[^\d]/g, '').slice(0, 3))
                            }
                            className={inputClass}
                        />
                    </div>
                </div>
                <p
                    className={`-mt-2 text-xs ${submitted && !rangeValid ? 'text-[#B42318]' : 'text-[#8996A9]'}`}
                >
                    Hasta {TABLE_LIMITS.maxBatch} mesas a la vez, números del{' '}
                    {TABLE_LIMITS.number.min} al {TABLE_LIMITS.number.max}.
                </p>
                <div>
                    <label htmlFor="tables-batch-capacity" className={labelClass}>
                        Capacidad de cada mesa
                    </label>
                    <CapacityField
                        id="tables-batch-capacity"
                        value={capacity}
                        onChange={setCapacity}
                        invalid={submitted && !capacityValid}
                    />
                    <p
                        className={`mt-1 text-xs ${submitted && !capacityValid ? 'text-[#B42318]' : 'text-[#8996A9]'}`}
                    >
                        {capacityValid
                            ? `Cada mesa: ${formatCapacity(capacityValue)}.`
                            : capacityHint}
                    </p>
                </div>
                {createBatch.error && (
                    <p
                        role="alert"
                        data-testid="tables-batch-error"
                        className="rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                    >
                        {errorText(createBatch.error, 'No se pudieron crear las mesas')}
                    </p>
                )}
            </form>
        </Modal>
    )
}

export function DeleteTableModal({
    table,
    onClose,
    onDeleted,
}: {
    table: DiningTable | null
    onClose: () => void
    onDeleted: (message: string) => void
}) {
    const { remove } = useTableMutations()
    const [tableId, setTableId] = useState(table?.id)
    if (table?.id !== tableId) {
        setTableId(table?.id)
        remove.reset()
    }
    return (
        <Modal
            open={Boolean(table)}
            onClose={onClose}
            closeDisabled={remove.isPending}
            title={table ? `¿Eliminar la mesa ${table.number}?` : 'Eliminar mesa'}
            description="Su QR dejará de funcionar y el número quedará libre para otra mesa."
            testId="table-delete-modal"
            footer={
                <div className="flex w-full gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={remove.isPending}
                        className={secondaryButton}
                    >
                        Cancelar
                    </button>
                    <button
                        type="button"
                        data-testid="table-delete-confirm"
                        disabled={remove.isPending || !table}
                        onClick={() =>
                            table &&
                            remove.mutate(table.id, {
                                onSuccess: () => onDeleted(`Mesa ${table.number} eliminada.`),
                            })
                        }
                        className="inline-flex flex-1 items-center justify-center rounded-xl bg-[#B42318] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#9A1D14] disabled:cursor-wait disabled:opacity-60"
                    >
                        {remove.isPending ? 'Eliminando…' : 'Eliminar mesa'}
                    </button>
                </div>
            }
        >
            {remove.error ? (
                <p role="alert" className="text-sm text-[#B42318]">
                    {errorText(remove.error, 'No se pudo eliminar la mesa')}
                </p>
            ) : (
                <p className="text-sm text-[#65738A]">
                    Si ya imprimiste su QR, retíralo de la mesa.
                </p>
            )}
        </Modal>
    )
}
