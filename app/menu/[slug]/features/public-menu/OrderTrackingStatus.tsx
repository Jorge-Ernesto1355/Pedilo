'use client'

import { Ban, Check, Hourglass } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { isTrackingFinished, type OrderTracking } from './orderTracking'

/**
 * Encabezado de la confirmación con el estado real de la solicitud. Nunca dice "preparando"
 * antes de que el restaurante acepte, y nunca dice que se envió un mensaje que no se envió.
 */
export function OrderTrackingStatus({
    tracking,
    orderNumber,
    checkFailed,
    titleId,
}: {
    tracking: OrderTracking | undefined
    orderNumber: number | undefined
    /** La última consulta falló (se reintenta sola). */
    checkFailed: boolean
    titleId: string
}) {
    const reducedMotion = useReducedMotion()
    const state = tracking?.state ?? 'REVIEWING'
    const number = tracking?.orderNumber ?? orderNumber
    // Ya listo (o entregado): el seguimiento lo dice, y debajo se puede calificar.
    const finished = isTrackingFinished(tracking)
    const view =
        state === 'ACCEPTED'
            ? {
                  eyebrow: finished
                      ? tracking?.fulfillmentType === 'DELIVERY'
                          ? 'Pedido entregado'
                          : 'Pedido listo'
                      : 'Pedido aceptado',
                  title: finished
                      ? tracking?.fulfillmentType === 'DELIVERY'
                          ? '¡Tu pedido fue entregado!'
                          : '¡Tu pedido está listo!'
                      : '¡Tu pedido fue aceptado!',
                  body: finished
                      ? '¡Buen provecho!'
                      : 'El restaurante ya lo recibió en cocina.',
                  tone: 'text-[#16803D]',
                  badge: 'bg-[#EAF8EF] text-[#16803D]',
                  Icon: Check,
              }
            : state === 'REJECTED' || state === 'CANCELLED'
              ? {
                    eyebrow: state === 'REJECTED' ? 'Pedido no aceptado' : 'Pedido cancelado',
                    title:
                        state === 'REJECTED'
                            ? 'Tu pedido no pudo ser aceptado'
                            : 'Tu pedido fue cancelado',
                    body:
                        state === 'REJECTED'
                            ? 'El restaurante no pudo aceptar tu solicitud.'
                            : 'Si ya habías pagado, escríbele al negocio.',
                    tone: 'text-[#B42318]',
                    badge: 'bg-[#FEF3F2] text-[#B42318]',
                    Icon: Ban,
                }
              : {
                    eyebrow: 'Solicitud enviada',
                    title: 'Estamos revisando tu pedido',
                    body: 'Tu solicitud fue enviada correctamente. El restaurante debe aceptarla antes de que quede confirmada.',
                    tone: 'text-[#9A4A05]',
                    badge: 'bg-[#FFF1E3] text-[#9A4A05]',
                    Icon: Hourglass,
                }

    return (
        <div data-cy="order-tracking" data-state={state} aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={state}
                    initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.22, ease: 'easeOut' }}
                >
                    <div
                        className={`relative mx-auto grid size-24 place-items-center rounded-[30px] ${view.badge}`}
                    >
                        <view.Icon className="size-9" strokeWidth={2.25} aria-hidden="true" />
                        {state === 'REVIEWING' && !reducedMotion && (
                            <span
                                aria-hidden="true"
                                className="absolute inset-0 rounded-[30px] border-2 border-[#E07A12]/40 motion-safe:animate-[request-arrive_1.8s_ease-out_infinite]"
                            />
                        )}
                    </div>
                    <p className={`mt-6 text-xs font-bold uppercase tracking-[.16em] ${view.tone}`}>
                        {view.eyebrow}
                        {number ? ` · Pedido #${String(number).padStart(3, '0')}` : ''}
                    </p>
                    <h2
                        id={titleId}
                        className="mt-3 font-display text-[clamp(1.9rem,7vw,2.6rem)] leading-[1.05] tracking-[-.05em] text-[#12234A]"
                    >
                        {view.title}
                    </h2>
                    <p className="mx-auto mt-4 max-w-md text-base leading-7 text-[#65738A]">
                        {view.body}
                    </p>
                    {(state === 'REJECTED' || state === 'CANCELLED') && tracking?.reason && (
                        <p
                            data-cy="order-tracking-reason"
                            className="mx-auto mt-4 max-w-md rounded-xl bg-[#F5F8FC] px-4 py-3 text-[15px] font-semibold leading-6 text-[#243556]"
                        >
                            Motivo: {tracking.reason}
                        </p>
                    )}
                    {state === 'REVIEWING' && (
                        <p className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#65738A]">
                            <span className="flex gap-1" aria-hidden="true">
                                {[0, 1, 2].map((dot) => (
                                    <span
                                        key={dot}
                                        className="size-1.5 rounded-full bg-[#E07A12] motion-safe:animate-pulse"
                                        style={{ animationDelay: `${dot * 180}ms` }}
                                    />
                                ))}
                            </span>
                            {checkFailed
                                ? 'No pudimos consultar el estado; volvemos a intentar.'
                                : 'Esta pantalla se actualiza sola.'}
                        </p>
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}
