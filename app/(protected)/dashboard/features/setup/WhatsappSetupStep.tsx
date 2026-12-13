'use client'

import { useEffect, useRef } from 'react'
import { ArrowRight, LoaderCircle } from 'lucide-react'
import { WhatsAppPhoneField } from '@/app/(protected)/create-menu/features/business-settings/WhatsAppPhoneField'
import { useWhatsappNumber } from '@/app/(protected)/create-menu/features/business-settings/useWhatsappNumber'
import { primaryButtonClass, SetupStepLayout } from './SetupStepLayout'

/** Paso 1: el número donde llegan los pedidos. Guarda igual que el panel de Negocio. */
export function WhatsappSetupStep({
    onSaved,
    onContinue,
}: {
    onSaved: () => void
    onContinue: () => void
}) {
    const { settings, savedNumber, saveWhatsapp } = useWhatsappNumber(true)
    const inputRef = useRef<HTMLInputElement>(null)
    const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

    useEffect(
        () => () => {
            if (advanceTimer.current) clearTimeout(advanceTimer.current)
        },
        [],
    )

    return (
        <SetupStepLayout
            eyebrow="Paso 1 · Esencial"
            title="¿A qué WhatsApp te llegan los pedidos?"
            description={
                <>
                    <p>
                        Cuando un cliente termine su pedido en tu menú, se abrirá su WhatsApp con el
                        pedido ya escrito, listo para enviarse a este número. El pedido también
                        aparece en tu panel, en Pedidos.
                    </p>
                    <p className="mt-2 text-xs leading-5 text-[#7A879A]">
                        Usa un número de México con WhatsApp activo, de preferencia el del negocio.
                    </p>
                </>
            }
        >
            <div className="max-w-md">
                {settings.isLoading ? (
                    <p className="flex items-center gap-2 text-sm text-[#65738A]">
                        <LoaderCircle
                            aria-hidden="true"
                            className="size-4 animate-spin motion-reduce:animate-none"
                        />
                        Cargando tu número…
                    </p>
                ) : settings.isError ? (
                    <div role="alert" className="text-sm text-[#B42318]">
                        No pudimos cargar tu configuración.{' '}
                        <button
                            type="button"
                            className="font-semibold underline"
                            onClick={() => void settings.refetch()}
                        >
                            Intentar de nuevo
                        </button>
                    </div>
                ) : (
                    <WhatsAppPhoneField
                        savedNumber={savedNumber}
                        onSave={saveWhatsapp}
                        inputRef={inputRef}
                        onSaved={() => {
                            onSaved()
                            // Un momento para que se vea la confirmación antes de pasar al menú.
                            advanceTimer.current = setTimeout(onContinue, 900)
                        }}
                    />
                )}
                {savedNumber && (
                    <button
                        type="button"
                        onClick={onContinue}
                        className={`${primaryButtonClass} mt-5`}
                    >
                        Continuar con tu menú
                        <ArrowRight aria-hidden="true" className="size-4" />
                    </button>
                )}
            </div>
        </SetupStepLayout>
    )
}
