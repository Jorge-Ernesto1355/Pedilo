'use client'

import { ArrowRight, MessageCircle } from 'lucide-react'
import { useBusinessShareLink } from '@/app/(protected)/create-menu/features/business-sharing/useBusinessShareLink'
import { ShareLinkButton } from '@/app/(protected)/create-menu/features/business-sharing/ShareLinkButton'
import { QrCodeButton } from '@/app/(protected)/create-menu/features/business-sharing/QrCodeButton'
import type { BusinessSetup, SetupStepId } from './setupApi'
import { missingEssentials, SETUP_STEP_COPY } from './setupSteps'
import { primaryButtonClass, secondaryButtonClass, SetupStepLayout } from './SetupStepLayout'

/** Paso 4: compartir el enlace y saber cómo llegan los pedidos. */
export function ShareSetupStep({
    setup,
    businessName,
    slug,
    qrCodeToken,
    isSaving,
    onGoTo,
    onFinish,
}: {
    setup: BusinessSetup
    businessName: string
    slug: string
    qrCodeToken?: string
    isSaving: boolean
    onGoTo: (step: SetupStepId) => void
    onFinish: () => void
}) {
    const sharing = useBusinessShareLink(slug, qrCodeToken)
    const missing = missingEssentials(setup)
    const whatsappText = `Ya puedes hacer tu pedido en ${businessName}: ${sharing.shareUrl}`

    return (
        <SetupStepLayout
            eyebrow="Paso 4"
            title={
                missing.length ? 'Casi listo para recibir pedidos' : '¡Listo para recibir pedidos!'
            }
            description={
                <p>
                    Comparte tu enlace en tus redes, en tu estado de WhatsApp o imprime tu código QR
                    para tu local. Tus clientes eligen en tu menú y te mandan el pedido.
                </p>
            }
        >
            {missing.length > 0 && (
                <div
                    role="status"
                    className="mb-5 rounded-2xl border border-[#F2D7A0] bg-[#FFF8EA] p-4 text-sm leading-6 text-[#7A5A12]"
                >
                    <p className="font-semibold">Antes de compartir, te falta:</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                        {missing.map((step) => (
                            <li key={step.id}>
                                <button
                                    type="button"
                                    onClick={() => onGoTo(step.id)}
                                    className="rounded-lg border border-[#E9C779] bg-white px-3 py-1.5 text-xs font-bold text-[#7A5A12] transition hover:border-[#C99A2E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C99A2E]/40"
                                >
                                    {SETUP_STEP_COPY[step.id].label}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}

            <div className="rounded-2xl border border-[#DCE5F3] bg-[#FBFCFE] p-4">
                <p className="text-xs font-semibold text-[#8996A9]">Tu enlace</p>
                <p className="mt-1 break-all font-semibold text-[#10224A]">{sharing.shareUrl}</p>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                    <ShareLinkButton
                        shareUrl={sharing.shareUrl}
                        copied={sharing.copied}
                        onCopy={sharing.copyLink}
                    />
                    <QrCodeButton shareUrl={sharing.qrShareUrl} />
                    <a
                        href={`https://wa.me/?text=${encodeURIComponent(whatsappText)}`}
                        target="_blank"
                        rel="noopener"
                        className={secondaryButtonClass}
                    >
                        <MessageCircle aria-hidden="true" className="size-4 text-[#1E6B45]" />
                        Enviar por WhatsApp
                    </a>
                </div>
            </div>

            <h3 className="mt-7 text-sm font-bold text-[#10224A]">Así te llegan los pedidos</h3>
            <ol className="mt-3 space-y-3 text-sm leading-6 text-[#4D5D78]">
                <HowItWorks number={1}>
                    Tu cliente abre tu enlace o escanea tu QR y elige sus productos.
                </HowItWorks>
                <HowItWorks number={2}>
                    Al confirmar, se abre su WhatsApp con el pedido escrito, listo para mandártelo.
                </HowItWorks>
                <HowItWorks number={3}>
                    Te llega el mensaje a tu WhatsApp y el pedido aparece en Pedidos, en tu panel.
                </HowItWorks>
            </ol>

            <button
                type="button"
                onClick={onFinish}
                disabled={isSaving}
                className={`${primaryButtonClass} mt-7 w-full sm:w-auto`}
            >
                Ir a mi panel
                <ArrowRight aria-hidden="true" className="size-4" />
            </button>
        </SetupStepLayout>
    )
}

function HowItWorks({ number, children }: { number: number; children: React.ReactNode }) {
    return (
        <li className="flex gap-3">
            <span
                aria-hidden="true"
                className="grid size-6 shrink-0 place-items-center rounded-full bg-[#EEF3FB] text-xs font-bold text-[#2451C5]"
            >
                {number}
            </span>
            <span>{children}</span>
        </li>
    )
}
