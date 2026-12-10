'use client'

import { useId, useState, type FormEvent } from 'react'
import { ExternalLink, LoaderCircle, Lock, Star } from 'lucide-react'
import { ApiError } from '@/app/auth/lib/client/api-error'
import type { OrderTracking } from './orderTracking'
import {
    FEEDBACK_COMMENT_MAX,
    FEEDBACK_ISSUE_LABEL,
    RATING_LABEL,
    issuesFor,
    useSendOrderFeedback,
    type FeedbackIssue,
} from './orderFeedback'

/**
 * Cuando el pedido ya está listo (o entregado), el cliente lo califica aquí mismo. La opinión
 * le llega solo al restaurante. Después, a todos por igual (sin importar la calificación) se
 * les ofrece dejar una reseña pública en Google, si el negocio tiene su enlace.
 */
export function OrderFeedbackPanel({
    token,
    tracking,
}: {
    token: string
    tracking: OrderTracking
}) {
    if (tracking.feedback) return <FeedbackThanks googleReviewUrl={tracking.googleReviewUrl} />
    if (!tracking.canRate) return null
    return <FeedbackForm token={token} tracking={tracking} />
}

function FeedbackForm({ token, tracking }: { token: string; tracking: OrderTracking }) {
    const send = useSendOrderFeedback(token)
    const [rating, setRating] = useState(0)
    const [issues, setIssues] = useState<FeedbackIssue[]>([])
    const [comment, setComment] = useState('')
    const [missingRating, setMissingRating] = useState(false)
    const titleId = useId()
    const commentId = useId()
    const errorId = useId()

    function toggleIssue(issue: FeedbackIssue) {
        setIssues((current) =>
            current.includes(issue) ? current.filter((item) => item !== issue) : [...current, issue],
        )
    }

    function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (send.isPending) return
        if (!rating) {
            setMissingRating(true)
            return
        }
        send.mutate({
            rating,
            issues: rating < 5 ? issues : [],
            comment: comment.trim() || null,
        })
    }

    const error = send.error
        ? send.error instanceof ApiError && send.error.code === 'FEEDBACK_NOT_ALLOWED'
            ? 'Este pedido ya no se puede calificar.'
            : 'No pudimos enviar tu opinión. Inténtalo de nuevo.'
        : missingRating
          ? 'Elige de 1 a 5 estrellas.'
          : null

    return (
        <form
            onSubmit={submit}
            aria-labelledby={titleId}
            data-cy="order-feedback-form"
            className="mt-7 rounded-2xl border border-[#DCE5F3] bg-[#F8FAFE] p-4 text-left sm:p-5"
        >
            <h3 id={titleId} className="text-base font-bold text-[#12234A]">
                ¿Cómo estuvo tu pedido?
            </h3>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-[#65738A]">
                <Lock className="size-3.5 shrink-0" aria-hidden="true" />
                Tu opinión le llega solo a {tracking.businessName}.
            </p>

            <div
                role="group"
                aria-label="Calificación"
                aria-describedby={error ? errorId : undefined}
                className="mt-4 flex items-center gap-1"
            >
                {[1, 2, 3, 4, 5].map((value) => {
                    const active = value <= rating
                    return (
                        <button
                            key={value}
                            type="button"
                            aria-pressed={rating === value}
                            aria-label={`${value} ${value === 1 ? 'estrella' : 'estrellas'}: ${RATING_LABEL[value]}`}
                            onClick={() => {
                                setRating(value)
                                setMissingRating(false)
                            }}
                            className="grid size-11 place-items-center rounded-xl transition hover:bg-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#E9B949]/30"
                        >
                            <Star
                                className={`size-8 transition-colors ${active ? 'fill-[#E9B949] text-[#E9B949]' : 'fill-transparent text-[#B8C3D4]'}`}
                                strokeWidth={1.75}
                                aria-hidden="true"
                            />
                        </button>
                    )
                })}
                <span className="ml-2 text-sm font-semibold text-[#243556]" aria-hidden="true">
                    {RATING_LABEL[rating]}
                </span>
            </div>

            {rating > 0 && rating < 5 && (
                <fieldset className="mt-4">
                    <legend className="text-sm font-semibold text-[#243556]">
                        ¿Qué podría mejorar?{' '}
                        <span className="font-normal text-[#65738A]">(opcional)</span>
                    </legend>
                    <div className="mt-2 flex flex-wrap gap-2">
                        {issuesFor(tracking.fulfillmentType).map((issue) => {
                            const selected = issues.includes(issue)
                            return (
                                <button
                                    key={issue}
                                    type="button"
                                    aria-pressed={selected}
                                    onClick={() => toggleIssue(issue)}
                                    className={`min-h-10 rounded-lg border px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/20 ${selected ? 'border-[#2451C5] bg-[#EEF3FF] text-[#2451C5]' : 'border-[#DCE5F3] bg-white text-[#53627A] hover:border-[#B9CDFD]'}`}
                                >
                                    {FEEDBACK_ISSUE_LABEL[issue]}
                                </button>
                            )
                        })}
                    </div>
                </fieldset>
            )}

            {rating > 0 && (
                <div className="mt-4">
                    <label htmlFor={commentId} className="text-sm font-semibold text-[#243556]">
                        {rating === 5 ? '¿Algo que quieras decirle?' : 'Cuéntale qué pasó'}{' '}
                        <span className="font-normal text-[#65738A]">(opcional)</span>
                    </label>
                    <textarea
                        id={commentId}
                        value={comment}
                        onChange={(event) => setComment(event.target.value)}
                        maxLength={FEEDBACK_COMMENT_MAX}
                        rows={3}
                        className="mt-2 w-full resize-none rounded-xl border border-[#DCE5F3] bg-white px-3.5 py-3 text-base text-[#12234A] outline-none transition focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/15"
                    />
                    <p className="mt-1 text-right text-[11px] text-[#8996A9]">
                        {comment.length}/{FEEDBACK_COMMENT_MAX}
                    </p>
                </div>
            )}

            {error && (
                <p id={errorId} role="alert" className="mt-3 text-sm font-semibold text-[#B42318]">
                    {error}
                </p>
            )}

            <button
                type="submit"
                disabled={send.isPending}
                aria-busy={send.isPending}
                className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#12234A] px-5 text-base font-bold text-white transition hover:bg-[#0B1836] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#12234A]/20 disabled:cursor-wait disabled:opacity-70"
            >
                {send.isPending && (
                    <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                )}
                {send.isPending ? 'Enviando…' : 'Enviar opinión'}
            </button>
        </form>
    )
}

function FeedbackThanks({ googleReviewUrl }: { googleReviewUrl?: string | null }) {
    return (
        <div
            data-cy="order-feedback-thanks"
            role="status"
            className="mt-7 rounded-2xl border border-[#DCE5F3] bg-[#F8FAFE] p-4 text-left sm:p-5"
        >
            <p className="text-base font-bold text-[#12234A]">¡Gracias por tu opinión!</p>
            <p className="mt-1 text-sm leading-6 text-[#65738A]">
                El restaurante ya la recibió y la va a tomar en cuenta.
            </p>
            {googleReviewUrl && (
                <>
                    <p className="mt-4 text-sm leading-6 text-[#243556]">
                        ¿Nos ayudas también con una reseña en Google? Así más personas conocen
                        este lugar.
                    </p>
                    <a
                        href={googleReviewUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[#DCE5F3] bg-white px-5 text-base font-bold text-[#12234A] transition hover:bg-[#F5F8FC] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#2451C5]/20"
                    >
                        Dejar reseña en Google
                        <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                </>
            )}
        </div>
    )
}
