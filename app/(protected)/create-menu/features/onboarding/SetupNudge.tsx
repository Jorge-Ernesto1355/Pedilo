'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { useBusinessSetup } from '@/app/(protected)/dashboard/features/setup/useBusinessSetup'
import {
    countFinishedSteps,
    SETUP_PATH,
    SETUP_STEP_COPY,
} from '@/app/(protected)/dashboard/features/setup/setupSteps'
import { AssistantBot } from './AssistantBot'

/**
 * En «Negocio», con el negocio ya creado pero sin terminar los primeros pasos: el mismo asistente
 * recuerda qué falta y lleva de vuelta a la guía. Llega abierto cuando la guía mandó aquí a la
 * persona (p. ej. a capturar productos a mano); si no, se queda como avatar para no estorbar.
 */
export function SetupNudge() {
    const setup = useBusinessSetup()
    const fromGuide = useSearchParams().get('guia')
    const [open, setOpen] = useState(Boolean(fromGuide))

    if (!setup.data || setup.data.completed || !setup.data.nextStep) return null
    const next = setup.data.nextStep
    const addingProducts = next === 'menu' && fromGuide === 'menu'

    return (
        <AssistantBot
            label="Primeros pasos de tu negocio"
            open={open}
            onOpenChange={setOpen}
            // Con WhatsApp guardado aparece «Nueva orden» en la misma esquina (GlobalNewOrderButton).
            raised={setup.data.steps.some(
                (step) => step.id === 'whatsapp' && step.status === 'done',
            )}
        >
            <div aria-live="polite">
                <p className="text-[11px] font-bold uppercase tracking-[.14em] text-[#2451C5]">
                    Primeros pasos · {countFinishedSteps(setup.data)} de {setup.data.steps.length}
                </p>
                {addingProducts ? (
                    <>
                        <p className="mt-1.5 text-[15px] font-bold leading-snug text-[#10224A]">
                            Agrega tus productos aquí
                        </p>
                        <p className="mt-2 text-sm leading-6 text-[#52627B]">
                            En «Tus menús», crea una categoría y agrega tus productos con su precio.
                            Cuando tengas al menos uno, vuelve a la guía para seguir.
                        </p>
                        <button
                            type="button"
                            onClick={() => {
                                document
                                    .getElementById('menus-title')
                                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                                setOpen(false)
                            }}
                            className="mt-3.5 inline-flex h-10 w-full items-center justify-center rounded-xl border border-[#C9D7EA] bg-white px-3 text-sm font-bold text-[#243556] transition hover:border-[#9EB3D8] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15"
                        >
                            Ir a «Tus menús»
                        </button>
                    </>
                ) : (
                    <>
                        <p className="mt-1.5 text-[15px] font-bold leading-snug text-[#10224A]">
                            Tu negocio casi está listo
                        </p>
                        <p className="mt-2 text-sm leading-6 text-[#52627B]">
                            Siguiente paso: {SETUP_STEP_COPY[next].nextAction.toLowerCase()}.
                        </p>
                    </>
                )}
                <Link
                    href={SETUP_PATH}
                    className="mt-2.5 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#1E40AF] px-3 text-sm font-bold text-white transition hover:bg-[#183991] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/20"
                >
                    {addingProducts ? 'Volver a la guía' : 'Continuar configuración'}
                    <ArrowRight aria-hidden="true" className="size-4" />
                </Link>
            </div>
        </AssistantBot>
    )
}
