'use client'

import { useEffect, useState } from 'react'
import { ArrowLeftRight, BellRing, LoaderCircle, ReceiptText } from 'lucide-react'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { requestTableCall, type DinerCall, type TableCallType } from './tableDinerApi'
import { formatWait, retryAfterSeconds } from './useRetryCountdown'

const COPY: Record<TableCallType, { idle: string; waiting: string; sent: string }> = {
    WAITER: {
        idle: 'Llamar al mesero',
        waiting: 'Mesero avisado',
        sent: 'Ya avisamos al mesero.',
    },
    BILL: {
        idle: 'Pedir la cuenta',
        waiting: 'Cuenta pedida',
        sent: 'Ya le pedimos tu cuenta al mesero.',
    },
}

function useNow(active: boolean) {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        if (!active) return
        const timer = window.setInterval(() => setNow(Date.now()), 1000)
        return () => window.clearInterval(timer)
    }, [active])
    return now
}

/**
 * Llamar al mesero / Pedir la cuenta / Cambiar de mesa. Mientras haya un aviso pendiente del
 * mismo tipo el botón queda en espera; después de enviarlo hay una pausa (la marca el servidor).
 */
export function DinerActions({
    token,
    dinerToken,
    pendingCalls,
    onCallChanged,
    onMoveTable,
}: {
    token: string
    dinerToken: string
    pendingCalls: DinerCall[]
    onCallChanged: () => void
    onMoveTable: () => void
}) {
    const [sending, setSending] = useState<TableCallType | null>(null)
    const [cooldownUntil, setCooldownUntil] = useState<Partial<Record<TableCallType, number>>>({})
    const [message, setMessage] = useState<{ tone: 'ok' | 'info' | 'error'; text: string } | null>(
        null,
    )
    const now = useNow(Object.values(cooldownUntil).some((until) => (until ?? 0) > Date.now()))

    async function call(type: TableCallType) {
        if (sending) return
        setSending(type)
        setMessage(null)
        try {
            const result = await requestTableCall(token, dinerToken, type)
            setCooldownUntil((current) => ({
                ...current,
                [type]: Date.now() + result.cooldownSeconds * 1000,
            }))
            setMessage(
                result.created
                    ? { tone: 'ok', text: COPY[type].sent }
                    : {
                          tone: 'info',
                          text: 'Tu llamada ya fue enviada. El mesero viene en camino.',
                      },
            )
            onCallChanged()
        } catch (error) {
            const retry = retryAfterSeconds(error)
            if (retry !== null)
                setCooldownUntil((current) => ({ ...current, [type]: Date.now() + retry * 1000 }))
            setMessage({
                tone: 'error',
                text: getUserFriendlyError(error, {
                    fallback: { description: 'No pudimos avisar al mesero. Intenta de nuevo.' },
                }).description,
            })
        } finally {
            setSending(null)
        }
    }

    function button(type: TableCallType, Icon: typeof BellRing) {
        const pending = pendingCalls.some((item) => item.type === type)
        const remaining = Math.max(0, Math.ceil(((cooldownUntil[type] ?? 0) - now) / 1000))
        const disabled = sending !== null || pending || remaining > 0
        return (
            <button
                type="button"
                data-testid={`diner-call-${type.toLowerCase()}`}
                data-call-state={pending ? 'pending' : remaining > 0 ? 'cooldown' : 'idle'}
                disabled={disabled}
                onClick={() => void call(type)}
                className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-bold transition disabled:cursor-not-allowed ${
                    pending
                        ? 'border-[#B8E2C8] bg-[#F3FAF5] text-[#17643A]'
                        : 'border-[#C9D7EA] bg-white text-[#12234A] hover:border-[#9EB3D8] disabled:opacity-60'
                }`}
            >
                {sending === type ? (
                    <LoaderCircle className="size-4 animate-spin" />
                ) : (
                    <Icon className="size-4 shrink-0" />
                )}
                <span className="truncate">
                    {pending
                        ? COPY[type].waiting
                        : remaining > 0
                          ? `${COPY[type].idle} (${formatWait(remaining)})`
                          : COPY[type].idle}
                </span>
            </button>
        )
    }

    return (
        <section aria-label="Avisos al mesero" className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
                {button('WAITER', BellRing)}
                {button('BILL', ReceiptText)}
            </div>
            {message && (
                <p
                    role={message.tone === 'error' ? 'alert' : 'status'}
                    data-testid="diner-call-message"
                    className={`rounded-xl px-3 py-2 text-sm font-semibold ${
                        message.tone === 'error'
                            ? 'bg-[#FFF4F2] text-[#B42318]'
                            : message.tone === 'info'
                              ? 'bg-[#EEF3FF] text-[#1E40AF]'
                              : 'bg-[#F3FAF5] text-[#17643A]'
                    }`}
                >
                    {message.text}
                </p>
            )}
            <button
                type="button"
                data-testid="diner-move-open"
                onClick={onMoveTable}
                className="inline-flex min-h-10 items-center gap-1.5 px-1 text-sm font-semibold text-[#2451C5]"
            >
                <ArrowLeftRight className="size-4" />
                Cambiar de mesa
            </button>
        </section>
    )
}
