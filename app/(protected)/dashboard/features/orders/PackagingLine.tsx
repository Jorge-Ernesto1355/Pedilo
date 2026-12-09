'use client'

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { Package } from 'lucide-react'

export function formatPackagingMoney(value: number) {
    return value.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * Para llevar: los desechables que se suman a la orden. El cajero puede quitarlos (el cliente
 * trae su recipiente, se queda a comer…); la cocina igual sabe cuántos empacar.
 */
export function PackagingLine({
    show,
    fee,
    waived,
    onWaivedChange,
}: {
    show: boolean
    fee: number
    waived: boolean
    onWaivedChange?: (waived: boolean) => void
}) {
    const reducedMotion = useReducedMotion()
    return (
        <AnimatePresence initial={false}>
            {show && (
                <motion.div
                    key="packaging-line"
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                    className="overflow-hidden"
                >
                    <div
                        data-testid="new-order-packaging"
                        className={`mt-3 flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors ${
                            waived
                                ? 'border-dashed border-[#D7E1EF] bg-white'
                                : 'border-[#F3D9B5] bg-[#FFF8EE]'
                        }`}
                    >
                        <span
                            aria-hidden="true"
                            className={`grid size-8 shrink-0 place-items-center rounded-lg transition-colors ${
                                waived
                                    ? 'bg-[#F1F5FA] text-[#8996A9]'
                                    : 'bg-[#FFE9CC] text-[#8A4300]'
                            }`}
                        >
                            <Package className="size-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-[#243556]">
                                {waived ? 'Sin cobro de desechables' : 'Desechables'}
                            </p>
                            <p className="text-xs text-[#65738A]">
                                {waived
                                    ? 'La cocina igual los empaca.'
                                    : 'Se suman al total de la orden.'}
                            </p>
                        </div>
                        <span
                            className={`text-sm font-bold tabular-nums transition-colors ${
                                waived ? 'text-[#A0ACBD] line-through' : 'text-[#12234A]'
                            }`}
                        >
                            ${formatPackagingMoney(fee)}
                        </span>
                        {onWaivedChange && (
                            <button
                                type="button"
                                onClick={() => onWaivedChange(!waived)}
                                data-testid="new-order-packaging-toggle"
                                className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold text-[#2451C5] transition-colors hover:bg-[#EEF3FF] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/15"
                            >
                                {waived ? 'Cobrar' : 'Quitar'}
                            </button>
                        )}
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
    )
}
