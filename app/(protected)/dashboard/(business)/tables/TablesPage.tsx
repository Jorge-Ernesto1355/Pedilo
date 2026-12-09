'use client'

import { useState } from 'react'
import Link from 'next/link'
import {
    Armchair,
    CircleCheck,
    Pencil,
    Plus,
    QrCode,
    Rows3,
    Trash2,
    Users,
    XCircle,
} from 'lucide-react'
import { formatMoney } from '../../features/dashboard-data/formatters'
import { callCopy, useMinutesAgo } from '../../features/tables/TableAlerts'
import { useTables } from '../../features/tables/useTables'
import { formatCapacity, TABLE_LIMITS, type DiningTable } from '../../features/tables/tablesApi'
import {
    DeleteTableModal,
    TableFormModal,
    TablesBatchModal,
} from '../../features/tables/TableForms'
import { TableQrModal } from '../../features/tables/TableQrModal'
import { TablesSkeleton } from '../../components/DashboardSkeletons'
import { TableActivationSetting } from '../../features/tables/TableActivationSetting'
import { DashboardErrorState } from '@/app/(protected)/dashboard/components/DashboardErrorState'
import { isFailing } from '@/src/lib/retry/queryFailure'

type FormState = { mode: 'create' } | { mode: 'edit'; table: DiningTable } | null

export default function TablesPage() {
    const tables = useTables()
    const ago = useMinutesAgo()
    const [form, setForm] = useState<FormState>(null)
    const [batchOpen, setBatchOpen] = useState(false)
    const [qrTableId, setQrTableId] = useState<string | null>(null)
    const [deleting, setDeleting] = useState<DiningTable | null>(null)
    const [notice, setNotice] = useState('')

    if (tables.isLoading && !isFailing(tables)) return <TablesSkeleton />

    const list = tables.data ?? []
    const seats = list.reduce((sum, table) => sum + table.capacity, 0)
    const nextNumber = Math.min(
        TABLE_LIMITS.number.max,
        list.reduce((max, table) => Math.max(max, table.number), 0) + 1,
    )
    const room = Math.max(0, TABLE_LIMITS.maxActiveTables - list.length)
    const atLimit = room === 0
    // El QR abierto se lee de la lista para mostrar el token nuevo al regenerarlo.
    const qrTable = list.find((table) => table.id === qrTableId) ?? null

    const saved = (message: string) => {
        setForm(null)
        setBatchOpen(false)
        setDeleting(null)
        setNotice(message)
    }

    return (
        <main className="bg-[#F6F8FC] px-4 py-6 sm:px-8 lg:px-12">
            <div className="mx-auto max-w-6xl space-y-6">
                <header className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                            Servicio en mesa
                        </p>
                        <h1 className="mt-1 text-3xl font-black tracking-[-.04em] text-[#10224A]">
                            Mesas
                        </h1>
                        <p className="mt-2 text-sm text-[#65738A]" data-testid="tables-summary">
                            {list.length === 0
                                ? 'Cada mesa tiene su propio QR para que los comensales pidan desde ahí.'
                                : `${list.length} ${list.length === 1 ? 'mesa' : 'mesas'} · ${seats} ${seats === 1 ? 'lugar' : 'lugares'} en total`}
                        </p>
                    </div>
                    {list.length > 0 && (
                        <div className="flex w-full gap-2 sm:w-auto">
                            <button
                                type="button"
                                data-testid="tables-batch-open"
                                disabled={atLimit}
                                onClick={() => setBatchOpen(true)}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] bg-white px-4 py-2.5 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                            >
                                <Rows3 className="size-4 text-[#2451C5]" />
                                Agregar varias
                            </button>
                            <button
                                type="button"
                                data-testid="table-create-open"
                                disabled={atLimit}
                                onClick={() => setForm({ mode: 'create' })}
                                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
                            >
                                <Plus className="size-4" />
                                Agregar mesa
                            </button>
                        </div>
                    )}
                </header>

                {list.length > 0 && <TableActivationSetting />}

                {atLimit && (
                    <p
                        data-testid="tables-limit-reached"
                        className="rounded-xl border border-[#F2D3A8] bg-[#FFF8EC] px-4 py-3 text-sm font-semibold text-[#8A4B00]"
                    >
                        Llegaste al máximo de {TABLE_LIMITS.maxActiveTables} mesas. Elimina una para
                        agregar otra.
                    </p>
                )}

                {notice && (
                    <div
                        role="status"
                        data-testid="tables-notice"
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE5F3] bg-white px-4 py-3 text-sm text-[#243556]"
                    >
                        {notice}
                        <button
                            data-tooltip="Cierra este mensaje"
                            type="button"
                            aria-label="Cerrar mensaje"
                            onClick={() => setNotice('')}
                        >
                            <XCircle className="size-4 text-[#8996A9]" />
                        </button>
                    </div>
                )}

                {isFailing(tables) ? (
                    <DashboardErrorState screen="tables" onRetry={() => tables.refetch()} />
                ) : list.length === 0 ? (
                    <section
                        data-testid="tables-empty"
                        className="grid gap-6 rounded-2xl border border-[#DCE5F3] bg-white p-6 sm:p-8 md:grid-cols-[1fr_auto] md:items-center"
                    >
                        <div>
                            <span className="grid size-11 place-items-center rounded-xl bg-[#EAF0FF] text-[#2451C5]">
                                <Armchair className="size-5" />
                            </span>
                            <h2 className="mt-4 text-xl font-black tracking-[-.03em] text-[#10224A]">
                                Agrega las mesas de tu local
                            </h2>
                            <ol className="mt-3 space-y-1.5 text-sm text-[#53647D]">
                                <li>1. Crea tus mesas con su número y cuántas personas caben.</li>
                                <li>2. Descarga e imprime el QR de cada una.</li>
                                <li>3. Los comensales escanean y piden desde su mesa.</li>
                            </ol>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row md:flex-col">
                            <button
                                type="button"
                                data-testid="tables-batch-open"
                                onClick={() => setBatchOpen(true)}
                                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#183991]"
                            >
                                <Rows3 className="size-4" />
                                Crear varias mesas
                            </button>
                            <button
                                type="button"
                                data-testid="table-create-open"
                                onClick={() => setForm({ mode: 'create' })}
                                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#C9D7EA] px-5 py-3 text-sm font-bold text-[#243556] transition hover:bg-[#F3F6FB]"
                            >
                                <Plus className="size-4" />
                                Solo una mesa
                            </button>
                        </div>
                    </section>
                ) : (
                    <ul
                        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
                        aria-label="Mesas"
                    >
                        {list.map((table) => {
                            // Libre y sin avisos: se distingue de un vistazo (verde, franja y
                            // etiqueta sólida). Los avisos de llamada o pendientes mandan.
                            const free =
                                !table.session &&
                                table.calls.length === 0 &&
                                table.moveRequests.length === 0
                            return (
                                <li
                                    key={table.id}
                                    data-testid="table-card"
                                    data-table-number={table.number}
                                    data-table-status={table.session ? 'occupied' : 'free'}
                                    data-has-call={table.calls.length > 0}
                                    className={`flex flex-col rounded-2xl border ${
                                        table.calls.length > 0
                                            ? 'border-[#E58C80] bg-white ring-2 ring-[#FCDAD4]'
                                            : (table.session?.pendingApprovalCount ?? 0) > 0 ||
                                                table.moveRequests.length > 0
                                              ? 'border-[#F2B77E] bg-white ring-2 ring-[#FFE3C7]'
                                              : free
                                                ? 'border-[#9FD8B3] border-t-4 border-t-[#1F9D55] bg-[#F3FBF6]'
                                                : 'border-[#DCE5F3] bg-white'
                                    }`}
                                >
                                    <Link
                                        href={`/dashboard/tables/${table.id}`}
                                        prefetch={false}
                                        data-testid="table-open-detail"
                                        aria-label={`Ver mesa ${table.number}`}
                                        className={`block rounded-t-2xl px-4 pb-3 outline-none transition focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2451C5] ${
                                            free
                                                ? 'pt-3.5 hover:bg-[#E8F6EE]'
                                                : 'pt-4 hover:bg-[#F8FAFD]'
                                        }`}
                                    >
                                        <span className="flex items-start justify-between gap-2">
                                            <span>
                                                <span className="block text-[11px] font-bold uppercase tracking-[.14em] text-[#8996A9]">
                                                    Mesa
                                                </span>
                                                <span className="block font-display text-4xl font-bold leading-none tracking-[-.05em] text-[#10224A]">
                                                    {table.number}
                                                </span>
                                            </span>
                                            <span
                                                data-testid="table-status"
                                                className={`mt-0.5 inline-flex items-center gap-1 rounded-md px-2 py-1 font-bold ${
                                                    table.session
                                                        ? 'bg-[#EAF0FF] text-[11px] text-[#1E40AF]'
                                                        : 'bg-[#16803D] text-xs text-white'
                                                }`}
                                            >
                                                {!table.session && (
                                                    <CircleCheck
                                                        className="size-3.5"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                {table.session ? 'Ocupada' : 'Libre'}
                                            </span>
                                        </span>
                                        <span
                                            data-testid="table-capacity"
                                            className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#53647D]"
                                        >
                                            <Users className="size-4 text-[#8996A9]" />
                                            {formatCapacity(table.capacity)}
                                        </span>
                                        {free && (
                                            <span
                                                data-testid="table-free-hint"
                                                className="mt-1 block text-sm font-semibold text-[#16803D]"
                                            >
                                                Lista para recibir comensales
                                            </span>
                                        )}
                                        {table.session && (
                                            <span
                                                data-testid="table-session-total"
                                                className="mt-1 block text-sm text-[#53647D]"
                                            >
                                                Cuenta{' '}
                                                <strong className="text-[#10224A]">
                                                    {formatMoney(
                                                        table.session.acceptedTotal,
                                                        'MXN',
                                                    )}
                                                </strong>
                                            </span>
                                        )}
                                        {table.today && (
                                            <span
                                                data-testid="table-today"
                                                className="mt-2 block border-t border-[#EDF2F8] pt-2 text-xs text-[#65738A]"
                                            >
                                                Hoy ·{' '}
                                                <strong
                                                    data-testid="table-today-count"
                                                    className="text-[#243556]"
                                                >
                                                    {table.today.accountsCount}{' '}
                                                    {table.today.accountsCount === 1
                                                        ? 'vez'
                                                        : 'veces'}
                                                </strong>{' '}
                                                ·{' '}
                                                <strong
                                                    data-testid="table-today-revenue"
                                                    className="text-[#243556]"
                                                >
                                                    {formatMoney(table.today.revenue, 'MXN')}
                                                </strong>
                                            </span>
                                        )}
                                        {table.calls.map((call) => (
                                            <span
                                                key={call.id}
                                                data-testid="table-call-badge"
                                                data-call-type={call.type}
                                                className="mt-2 flex items-center gap-1.5 rounded-md bg-[#FFECE8] px-2 py-1 text-xs font-bold text-[#9A2A1F]"
                                            >
                                                <span className="size-1.5 shrink-0 rounded-full bg-[#D6452F]" />
                                                {callCopy[call.type].label} · {ago(call.createdAt)}
                                            </span>
                                        ))}
                                        {table.session?.needsVerification && (
                                            <span
                                                data-testid="table-verify-badge"
                                                className="mt-2 flex items-center gap-1.5 rounded-md bg-[#FFF1E3] px-2 py-1 text-xs font-bold text-[#9A4A05]"
                                            >
                                                <span className="size-1.5 shrink-0 rounded-full bg-[#E07B16]" />
                                                Mesa libre: verificar
                                            </span>
                                        )}
                                        {table.session?.stale && (
                                            <span
                                                data-testid="table-stale-badge"
                                                className="mt-2 flex items-center gap-1.5 rounded-md bg-[#F1F4F9] px-2 py-1 text-xs font-bold text-[#53647D]"
                                            >
                                                Cuenta antigua sin cerrar
                                            </span>
                                        )}
                                        {table.moveRequests.length > 0 && (
                                            <span
                                                data-testid="table-move-badge"
                                                className="mt-2 flex items-center gap-1.5 rounded-md bg-[#EEF3FF] px-2 py-1 text-xs font-bold text-[#1E40AF]"
                                            >
                                                Cambio de mesa por aprobar
                                            </span>
                                        )}
                                        {(table.session?.pendingApprovalCount ?? 0) > 0 && (
                                            <span
                                                data-testid="table-pending-count"
                                                className="mt-2 inline-flex items-center gap-1.5 rounded-md bg-[#FFF1E3] px-2 py-1 text-xs font-bold text-[#9A4A05]"
                                            >
                                                <span className="size-1.5 rounded-full bg-[#E07A12]" />
                                                {table.session!.pendingApprovalCount} por aceptar
                                            </span>
                                        )}
                                    </Link>
                                    <div
                                        className={`mt-auto flex items-center border-t p-1.5 ${
                                            free ? 'border-[#D5EEDD]' : 'border-[#EDF2F8]'
                                        }`}
                                    >
                                        <button
                                            type="button"
                                            data-testid="table-qr-open"
                                            onClick={() => setQrTableId(table.id)}
                                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-bold text-[#1E40AF] transition hover:bg-[#EEF3FF]"
                                        >
                                            <QrCode className="size-4" />
                                            QR
                                        </button>
                                        <button
                                            data-tooltip="Edita esta mesa"
                                            type="button"
                                            data-testid="table-edit-open"
                                            aria-label={`Editar mesa ${table.number}`}
                                            onClick={() => setForm({ mode: 'edit', table })}
                                            className="grid size-9 place-items-center rounded-lg text-[#53647D] transition hover:bg-[#F3F6FB] hover:text-[#10224A]"
                                        >
                                            <Pencil className="size-4" />
                                        </button>
                                        <button
                                            data-tooltip="Elimina esta mesa"
                                            type="button"
                                            data-testid="table-delete-open"
                                            aria-label={`Eliminar mesa ${table.number}`}
                                            onClick={() => setDeleting(table)}
                                            className="grid size-9 place-items-center rounded-lg text-[#B42318] transition hover:bg-[#FFF4F2]"
                                        >
                                            <Trash2 className="size-4" />
                                        </button>
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </div>

            <TableFormModal
                open={form !== null}
                table={form?.mode === 'edit' ? form.table : null}
                suggestedNumber={nextNumber}
                onClose={() => setForm(null)}
                onSaved={saved}
            />
            <TablesBatchModal
                open={batchOpen}
                suggestedFrom={nextNumber}
                room={room}
                onClose={() => setBatchOpen(false)}
                onSaved={saved}
            />
            <TableQrModal table={qrTable} onClose={() => setQrTableId(null)} />
            <DeleteTableModal
                table={deleting}
                onClose={() => setDeleting(null)}
                onDeleted={saved}
            />
        </main>
    )
}
