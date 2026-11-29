'use client'

import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Minus, Plus } from 'lucide-react'
import { Modal } from '@/app/components/ui/Modal'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { getMoveOptions, moveToTable, type MoveOption, type MoveOutcome } from './tableDinerApi'

const PARTY = { min: 1, max: 20 }

/**
 * Cambiar de mesa: el comensal dice cuántos son y elige una mesa con lugar. Una libre es
 * inmediata (sus pedidos y su cuenta pasan con él); una ocupada la aprueba el mesero.
 */
export function MoveTableDialog({
    open,
    token,
    dinerToken,
    tableNumber,
    onClose,
    onDone,
}: {
    open: boolean
    token: string
    dinerToken: string
    tableNumber: number
    onClose: () => void
    onDone: (outcome: MoveOutcome) => void
}) {
    const [partySize, setPartySize] = useState(2)
    const [selected, setSelected] = useState<MoveOption | null>(null)
    const options = useQuery({
        queryKey: ['diner-move-options', token, partySize],
        queryFn: () => getMoveOptions(token, dinerToken, partySize),
        enabled: open,
        staleTime: 0,
    })
    const move = useMutation({
        mutationFn: (option: MoveOption) =>
            moveToTable(token, dinerToken, { tableNumber: option.number, partySize }),
        onSuccess: (outcome) => {
            setSelected(null)
            onDone(outcome)
        },
        onError: () => void options.refetch(),
    })

    const free = options.data?.filter((option) => !option.occupied) ?? []
    const occupied = options.data?.filter((option) => option.occupied) ?? []

    function changeParty(delta: number) {
        setSelected(null)
        move.reset()
        setPartySize((current) => Math.min(PARTY.max, Math.max(PARTY.min, current + delta)))
    }

    function optionButton(option: MoveOption) {
        const active = selected?.number === option.number
        return (
            <button
                key={option.number}
                type="button"
                data-testid="diner-move-option"
                data-table-number={option.number}
                data-occupied={option.occupied}
                aria-pressed={active}
                onClick={() => {
                    move.reset()
                    setSelected(option)
                }}
                className={`flex min-h-14 flex-col items-start justify-center rounded-xl border px-3 py-2 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-[#1E40AF]/30 ${
                    active
                        ? 'border-[#1E40AF] bg-[#EEF3FF] ring-2 ring-[#1E40AF]/15'
                        : 'border-[#D7E1EF] bg-white hover:border-[#9EB3D8]'
                }`}
            >
                <span className="font-bold text-[#12234A]">Mesa {option.number}</span>
                <span className="text-xs text-[#65738A]">
                    {option.capacity} {option.capacity === 1 ? 'persona' : 'personas'}
                </span>
            </button>
        )
    }

    return (
        <Modal
            open={open}
            onClose={onClose}
            closeDisabled={move.isPending}
            title="Cambiar de mesa"
            description={`Ahora estás en la mesa ${tableNumber}. Tus pedidos y tu cuenta se van contigo.`}
            testId="diner-move-dialog"
            footer={
                <button
                    type="button"
                    data-testid="diner-move-confirm"
                    disabled={!selected || move.isPending}
                    onClick={() => selected && move.mutate(selected)}
                    className="inline-flex w-full items-center justify-center rounded-xl bg-[#1E40AF] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#183991] disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {move.isPending
                        ? 'Enviando…'
                        : !selected
                          ? 'Elige una mesa'
                          : selected.occupied
                            ? `Pedir pasarme a la mesa ${selected.number}`
                            : `Cambiarme a la mesa ${selected.number}`}
                </button>
            }
        >
            <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-[#243556]">¿Cuántos son?</span>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        aria-label="Una persona menos"
                        disabled={partySize <= PARTY.min}
                        onClick={() => changeParty(-1)}
                        className="grid size-10 place-items-center rounded-xl border border-[#D7E1EF] outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]/30 disabled:opacity-40"
                    >
                        <Minus className="size-4" />
                    </button>
                    <span
                        data-testid="diner-move-party"
                        className="w-8 text-center text-lg font-bold"
                    >
                        {partySize}
                    </span>
                    <button
                        type="button"
                        aria-label="Una persona más"
                        disabled={partySize >= PARTY.max}
                        onClick={() => changeParty(1)}
                        className="grid size-10 place-items-center rounded-xl border border-[#D7E1EF] outline-none focus-visible:ring-2 focus-visible:ring-[#1E40AF]/30 disabled:opacity-40"
                    >
                        <Plus className="size-4" />
                    </button>
                </div>
            </div>

            {options.isLoading ? (
                <div className="mt-4 grid grid-cols-3 gap-2" aria-busy="true">
                    {Array.from({ length: 6 }, (_, index) => (
                        <div key={index} className="h-14 animate-pulse rounded-xl bg-[#E8EEF6]" />
                    ))}
                </div>
            ) : options.isError ? (
                <p role="alert" className="mt-4 text-sm text-[#B42318]">
                    {getUserFriendlyError(options.error).description}
                </p>
            ) : free.length === 0 && occupied.length === 0 ? (
                <p data-testid="diner-move-empty" className="mt-4 text-sm text-[#65738A]">
                    No hay mesas con lugar para {partySize}{' '}
                    {partySize === 1 ? 'persona' : 'personas'}. Pregunta al mesero.
                </p>
            ) : (
                <div className="mt-4 space-y-4">
                    {free.length > 0 && (
                        <div>
                            <p className="text-xs font-bold uppercase tracking-[.12em] text-[#16803D]">
                                Libres · cambio inmediato
                            </p>
                            <div className="mt-2 grid grid-cols-3 gap-2">
                                {free.map(optionButton)}
                            </div>
                        </div>
                    )}
                    {occupied.length > 0 && (
                        <div>
                            <p className="text-xs font-bold uppercase tracking-[.12em] text-[#9A4A05]">
                                Ocupadas · el mesero debe aprobarlo
                            </p>
                            <div className="mt-2 grid grid-cols-3 gap-2">
                                {occupied.map(optionButton)}
                            </div>
                        </div>
                    )}
                </div>
            )}
            {move.error && (
                <p
                    role="alert"
                    data-testid="diner-move-error"
                    className="mt-3 rounded-xl bg-[#FFF4F2] px-3 py-2 text-sm text-[#B42318]"
                >
                    {getUserFriendlyError(move.error).description}
                </p>
            )}
        </Modal>
    )
}
