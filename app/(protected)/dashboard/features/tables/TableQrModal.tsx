/* eslint-disable @next/next/no-img-element -- QR output is generated as a data URL in the browser. */

'use client'

import { useEffect, useState } from 'react'
import { Download, FileCode, RotateCcw, TriangleAlert } from 'lucide-react'
import { Modal } from '@/app/components/ui/Modal'
import { normalizeApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { formatCapacity, type DiningTable } from './tablesApi'
import { downloadDataUrl, downloadSvg, renderTableQrCard, tableQrUrl } from './tableQr'
import { useTableMutations } from './useTables'

type Rendered = { url: string; cardDataUrl: string; qrDataUrl: string; svgMarkup: string }

export function TableQrModal({
    table,
    onClose,
}: {
    table: DiningTable | null
    onClose: () => void
}) {
    const { regenerateQr } = useTableMutations()
    const [rendered, setRendered] = useState<Rendered | null>(null)
    const [renderError, setRenderError] = useState('')
    const [confirmingRegenerate, setConfirmingRegenerate] = useState(false)
    const [regenerated, setRegenerated] = useState(false)
    const [tableId, setTableId] = useState(table?.id)

    // Reinicia el estado al abrir otra mesa (ajuste durante el render, sin efecto).
    if (table?.id !== tableId) {
        setTableId(table?.id)
        setConfirmingRegenerate(false)
        setRegenerated(false)
        regenerateQr.reset()
    }

    const url = table ? tableQrUrl(table.qrToken) : null
    const number = table?.number

    useEffect(() => {
        if (!url || number === undefined) return
        let cancelled = false
        renderTableQrCard(url, number)
            .then((result) => {
                if (!cancelled) {
                    setRendered({ url, ...result })
                    setRenderError('')
                }
            })
            .catch(() => {
                if (!cancelled)
                    setRenderError('No pudimos generar el código QR. Inténtalo de nuevo.')
            })
        return () => {
            cancelled = true
        }
    }, [url, number])

    const current = rendered && rendered.url === url ? rendered : null
    const regenerateError = regenerateQr.error
        ? getUserFriendlyError(normalizeApiError(regenerateQr.error), {
              fallback: { title: 'No se pudo cambiar el QR' },
          }).description
        : ''

    return (
        <Modal
            open={Boolean(table)}
            onClose={onClose}
            closeDisabled={regenerateQr.isPending}
            title={table ? `QR de la mesa ${table.number}` : 'QR de la mesa'}
            description="Imprímelo y colócalo en la mesa. Al escanearlo, los comensales abren el menú de esta mesa."
            testId="table-qr-modal"
            footer={
                <div className="flex w-full gap-2">
                    <button
                        type="button"
                        data-testid="table-qr-download-png"
                        disabled={!current}
                        onClick={() =>
                            current &&
                            table &&
                            downloadDataUrl(current.cardDataUrl, `mesa-${table.number}-qr.png`)
                        }
                        className="inline-flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-3 py-2.5 text-sm font-bold text-white transition hover:bg-[#183991] disabled:opacity-50"
                    >
                        <Download className="size-4 shrink-0" />
                        Descargar para imprimir
                    </button>
                    <button
                        type="button"
                        data-testid="table-qr-download-svg"
                        disabled={!current}
                        onClick={() =>
                            current &&
                            table &&
                            downloadSvg(current.svgMarkup, `mesa-${table.number}-qr.svg`)
                        }
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#C9D7EA] px-3 py-2.5 text-sm font-bold text-[#243556] transition hover:bg-[#F3F6FB] disabled:opacity-50"
                    >
                        <FileCode className="size-4" />
                        SVG
                    </button>
                </div>
            }
        >
            {table && (
                <div className="flex flex-col items-center text-center">
                    {renderError ? (
                        <p role="alert" className="py-10 text-sm text-[#B42318]">
                            {renderError}
                        </p>
                    ) : current ? (
                        <img
                            data-testid="table-qr-image"
                            width={224}
                            height={224}
                            src={current.qrDataUrl}
                            alt={`Código QR de la mesa ${table.number}`}
                            className="size-[min(14rem,28dvh,calc(100vw-4rem))] rounded-xl border border-[#E2E9F3] p-2"
                        />
                    ) : (
                        <div className="grid size-[min(14rem,28dvh,calc(100vw-4rem))] place-items-center rounded-xl bg-[#F3F6FB] text-sm text-[#8996A9]">
                            Generando código…
                        </div>
                    )}
                    <p className="mt-3 font-display text-lg font-bold tracking-[-.03em] text-[#10224A]">
                        Mesa {table.number}
                        <span className="ml-2 text-sm font-semibold tracking-normal text-[#65738A]">
                            {formatCapacity(table.capacity)}
                        </span>
                    </p>
                    {regenerated && (
                        <p
                            role="status"
                            data-testid="table-qr-regenerated"
                            className="mt-3 w-full rounded-xl bg-[#EAF8EF] px-3 py-2 text-sm font-semibold text-[#16803D]"
                        >
                            Listo: este es el QR nuevo. Imprímelo y reemplaza el anterior.
                        </p>
                    )}

                    <div className="mt-5 w-full border-t border-[#E8EEF6] pt-4 text-left">
                        {confirmingRegenerate ? (
                            <div className="rounded-xl border border-[#F2D3A8] bg-[#FFF8EC] p-3">
                                <p className="flex items-start gap-2 text-sm font-semibold text-[#8A4B00]">
                                    <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                                    El QR impreso de la mesa {table.number} dejará de funcionar de
                                    inmediato.
                                </p>
                                <div className="mt-3 flex gap-2">
                                    <button
                                        type="button"
                                        data-testid="table-qr-regenerate-confirm"
                                        disabled={regenerateQr.isPending}
                                        onClick={() =>
                                            regenerateQr.mutate(table.id, {
                                                onSuccess: () => {
                                                    setConfirmingRegenerate(false)
                                                    setRegenerated(true)
                                                },
                                            })
                                        }
                                        className="rounded-lg bg-[#8A4B00] px-3 py-2 text-xs font-bold text-white disabled:cursor-wait disabled:opacity-60"
                                    >
                                        {regenerateQr.isPending ? 'Cambiando…' : 'Sí, cambiar QR'}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={regenerateQr.isPending}
                                        onClick={() => setConfirmingRegenerate(false)}
                                        className="rounded-lg px-3 py-2 text-xs font-bold text-[#53647D]"
                                    >
                                        Cancelar
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <button
                                type="button"
                                data-testid="table-qr-regenerate"
                                onClick={() => {
                                    regenerateQr.reset()
                                    setConfirmingRegenerate(true)
                                }}
                                className="inline-flex items-center gap-2 text-sm font-semibold text-[#53647D] hover:text-[#10224A]"
                            >
                                <RotateCcw className="size-4" />
                                Cambiar QR (si se perdió o lo fotografiaron)
                            </button>
                        )}
                        {regenerateError && (
                            <p role="alert" className="mt-2 text-sm text-[#B42318]">
                                {regenerateError}
                            </p>
                        )}
                    </div>
                </div>
            )}
        </Modal>
    )
}
