'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { MessageSquarePlus, Pencil } from 'lucide-react'
import type { CartLine } from '@/app/menu/[slug]/features/public-menu/types'
import {
    CART_NOTE_MAX_LENGTH,
    normalizeCartNote,
} from '@/app/menu/[slug]/features/public-menu/useOrderCart'

const chipClass =
    'inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#C9D7EA] bg-[#F4F7FF] px-2.5 text-xs font-bold text-[#1E40AF] transition hover:border-[#2451C5] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15'

/**
 * Acciones de un renglón del carrito de Nueva orden: "Editar" (extras, ingredientes, cantidad)
 * y el comentario de cocina ("semi dorado"), que la comanda muestra como etiqueta del producto.
 */
export function CartLineActions({
    line,
    onEdit,
    onNoteChange,
}: {
    line: CartLine
    onEdit: () => void
    onNoteChange: (note: string) => void
}) {
    // Abierto por el botón (con foco) o porque el renglón ya tiene comentario (sin foco).
    const [opened, setOpened] = useState(false)
    const showField = opened || Boolean(line.note)

    return (
        <div className="mt-1.5">
            <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={onEdit} className={chipClass}>
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Editar
                </button>
                {!showField && (
                    <button
                        type="button"
                        data-cy="cart-add-note"
                        onClick={() => setOpened(true)}
                        aria-label={`Agregar comentario a ${line.product.name}`}
                        className={chipClass}
                    >
                        <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                        Comentario
                    </button>
                )}
            </div>
            {showField && (
                <NoteField
                    productName={line.product.name}
                    value={line.note ?? ''}
                    autoFocus={opened && !line.note}
                    onCommit={(note) => {
                        onNoteChange(note)
                        if (!note) setOpened(false)
                    }}
                />
            )}
        </div>
    )
}

function NoteField({
    productName,
    value,
    autoFocus,
    onCommit,
}: {
    productName: string
    value: string
    autoFocus: boolean
    onCommit: (note: string) => void
}) {
    const id = useId()
    const [draft, setDraft] = useState(value)
    // Lo último que se guardó y la función vigente, para guardar también si el campo se
    // desmonta sin perder el foco (p. ej. al cerrar la lista del carrito en el celular).
    const committed = useRef(normalizeCartNote(value))
    const latest = useRef({ draft, onCommit })
    useEffect(() => {
        latest.current = { draft, onCommit }
    })

    function commit() {
        const note = normalizeCartNote(latest.current.draft)
        if (note === committed.current) return
        committed.current = note
        latest.current.onCommit(note)
    }

    useEffect(() => commit, [])

    return (
        <div className="pedilo-reveal mt-2">
            <label htmlFor={id} className="sr-only">
                Comentario para cocina de {productName}
            </label>
            <div className="relative">
                <input
                    id={id}
                    data-cy="cart-note"
                    value={draft}
                    autoFocus={autoFocus}
                    maxLength={CART_NOTE_MAX_LENGTH}
                    placeholder="Ej. semi dorado, más crudo"
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={commit}
                    onKeyDown={(event) => {
                        if (event.key !== 'Enter') return
                        event.preventDefault()
                        event.currentTarget.blur()
                    }}
                    className="h-9 w-full rounded-lg border border-[#D7E1EF] bg-white pl-3 pr-14 text-sm text-[#243556] outline-none transition placeholder:text-[#A0ACBD] focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10"
                />
                <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center text-[11px] tabular-nums text-[#8996A9]"
                >
                    {draft.length}/{CART_NOTE_MAX_LENGTH}
                </span>
            </div>
        </div>
    )
}
