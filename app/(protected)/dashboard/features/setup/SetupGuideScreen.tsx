'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Check } from 'lucide-react'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import { useCurrentBusiness } from '@/app/(protected)/create-menu/features/business-profile/useCurrentBusiness'
import { BotAvatarCanvas } from '@/app/(protected)/create-menu/features/onboarding/AssistantBot'
import { CreateMenuErrorState } from '@/app/(protected)/create-menu/components/CreateMenuStates'
import type { BusinessSetup, OptionalSetupStepId, SetupStepId } from './setupApi'
import { countFinishedSteps, SETUP_STEP_COPY } from './setupSteps'
import { useBusinessSetup, useRefreshBusinessSetup, useUpdateSetupStep } from './useBusinessSetup'
import { WhatsappSetupStep } from './WhatsappSetupStep'
import { MenuSetupStep } from './MenuSetupStep'
import { ReviewSetupStep } from './ReviewSetupStep'
import { ShareSetupStep } from './ShareSetupStep'
import { requestNavTour } from '../nav-tour/navTourStorage'

const STATUS_TEXT = { done: 'Listo', skipped: 'Omitido', pending: 'Pendiente' } as const

/** El paso que sigue a `from` si `from` ya quedó hecho (sin esperar a que el servidor responda). */
export function stepAfter(setup: BusinessSetup, from: SetupStepId): SetupStepId {
    const index = setup.steps.findIndex((step) => step.id === from)
    return (
        setup.steps.slice(index + 1).find((step) => step.status === 'pending')?.id ??
        setup.steps.find((step) => step.id !== from && step.status === 'pending')?.id ??
        'share'
    )
}

/**
 * Segunda etapa: con el negocio ya creado, lleva de la mano hasta recibir pedidos. Empieza en lo
 * primero que falte (lo ya guardado no se vuelve a pedir) y se puede salir y volver cuando sea:
 * el avance se deduce de los datos y de los pasos opcionales guardados en el servidor.
 */
export function SetupGuideScreen({ isNewBusiness }: { isNewBusiness: boolean }) {
    const router = useRouter()
    const setup = useBusinessSetup()
    const business = useCurrentBusiness()
    const refreshSetup = useRefreshBusinessSetup()
    const updateStep = useUpdateSetupStep()
    const [selected, setSelected] = useState<SetupStepId | null>(null)

    if (setup.isError || business.isError) {
        return (
            <main className="mx-auto max-w-3xl px-5 py-12 sm:px-8">
                <CreateMenuErrorState
                    title="No pudimos cargar tus primeros pasos"
                    description="Revisa tu conexión e inténtalo de nuevo. Tu avance está guardado."
                    onRetry={async () => {
                        await Promise.all([setup.refetch(), business.refetch()])
                    }}
                />
            </main>
        )
    }

    if (!setup.data || !business.data) return <SetupGuideSkeleton />

    const data = setup.data
    const current = selected ?? data.nextStep ?? 'share'
    const finished = countFinishedSteps(data)
    const name = business.data.name ?? 'Tu negocio'

    async function mark(step: OptionalSetupStepId, status: 'done' | 'skipped') {
        try {
            await updateStep.mutateAsync({ step, status })
            return true
        } catch (error) {
            notify.error({
                title: 'No pudimos guardar tu avance',
                description: friendlyNotificationError(error, 'Intenta de nuevo en un momento.'),
            })
            return false
        }
    }

    const title = data.completed
        ? 'Tu negocio está listo para vender'
        : isNewBusiness
          ? `¡«${name}» ya está en Pedilo!`
          : 'Deja tu negocio listo para vender'
    const subtitle = data.completed
        ? 'Ya tienes todo lo necesario. Aquí tienes tu enlace cuando quieras compartirlo.'
        : isNewBusiness
          ? 'Tu negocio se creó correctamente. Ahora solo faltan unos pasos para recibir tu primer pedido.'
          : 'Tu avance se guarda solo: puedes salir y continuar cuando quieras.'

    return (
        <main className="mx-auto max-w-[1180px] px-5 py-8 sm:px-8 lg:px-10 lg:py-10">
            <header className="flex flex-col gap-4 border-b border-[#DCE5F3] pb-6 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex items-start gap-4">
                    <span className="hidden shrink-0 sm:block" aria-hidden="true">
                        <BotAvatarCanvas type="clover" state="default" size={64} />
                    </span>
                    <div>
                        <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                            Primeros pasos · {finished} de {data.steps.length}
                        </p>
                        <h1 className="mt-2 font-display text-3xl leading-[1.02] tracking-[-.05em] text-[#12234A] sm:text-4xl">
                            {title}
                        </h1>
                        <p className="mt-2 max-w-[62ch] text-sm leading-6 text-[#65738A]">
                            {subtitle}
                        </p>
                    </div>
                </div>
                {!data.completed && (
                    <Link
                        href="/dashboard"
                        className="self-start text-sm font-semibold text-[#65738A] underline-offset-4 transition hover:text-[#243556] hover:underline sm:self-auto"
                    >
                        Hacer esto después
                    </Link>
                )}
            </header>

            <div className="mt-6 grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:gap-8">
                <nav aria-label="Pasos para empezar a vender">
                    <ol className="grid grid-cols-4 gap-1.5 lg:grid-cols-1 lg:gap-1">
                        {data.steps.map((step, index) => {
                            const active = step.id === current
                            const done = step.status !== 'pending'
                            return (
                                <li key={step.id}>
                                    <button
                                        type="button"
                                        onClick={() => setSelected(step.id)}
                                        aria-current={active ? 'step' : undefined}
                                        className={`flex w-full flex-col items-center gap-1.5 rounded-xl px-1.5 py-2.5 text-center transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1E40AF]/15 lg:flex-row lg:gap-3 lg:px-3 lg:text-left ${active ? 'bg-white shadow-[0_4px_14px_rgb(20_48_105_/_0.08)] ring-1 ring-[#C9D7EA]' : 'hover:bg-white/70'}`}
                                    >
                                        <span
                                            aria-hidden="true"
                                            className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold ${done ? 'bg-[#2E9B62] text-white' : active ? 'bg-[#1E40AF] text-white' : 'border border-[#C9D7EA] bg-white text-[#65738A]'}`}
                                        >
                                            {done ? <Check className="size-3.5" /> : index + 1}
                                        </span>
                                        <span className="min-w-0">
                                            <span
                                                className={`block truncate text-xs font-bold lg:hidden ${active ? 'text-[#10224A]' : 'text-[#4D5D78]'}`}
                                            >
                                                {SETUP_STEP_COPY[step.id].short}
                                            </span>
                                            <span
                                                className={`hidden text-sm font-bold lg:block ${active ? 'text-[#10224A]' : 'text-[#4D5D78]'}`}
                                            >
                                                {SETUP_STEP_COPY[step.id].label}
                                            </span>
                                            <span className="hidden text-xs text-[#8996A9] lg:block">
                                                {STATUS_TEXT[step.status]}
                                                {step.optional && step.status === 'pending'
                                                    ? ' · Opcional'
                                                    : ''}
                                            </span>
                                            <span className="sr-only lg:hidden">
                                                {STATUS_TEXT[step.status]}
                                            </span>
                                        </span>
                                    </button>
                                </li>
                            )
                        })}
                    </ol>
                </nav>

                <section className="min-w-0 rounded-[24px] border border-[#DCE5F3] bg-white p-5 shadow-[0_8px_30px_rgba(30,50,120,0.05)] sm:p-8">
                    {current === 'whatsapp' && (
                        <WhatsappSetupStep
                            onSaved={() => {
                                // Se queda en este paso hasta que pasa solo (onContinue): si no,
                                // al refrescar el avance saltaba al siguiente sin mostrar
                                // "Número guardado correctamente."
                                setSelected('whatsapp')
                                void refreshSetup()
                            }}
                            onContinue={() => setSelected(stepAfter(data, 'whatsapp'))}
                        />
                    )}
                    {current === 'menu' && (
                        <MenuSetupStep
                            productCount={data.productCount}
                            onImported={() => void refreshSetup()}
                            onContinue={() => setSelected(stepAfter(data, 'menu'))}
                        />
                    )}
                    {current === 'review' && (
                        <ReviewSetupStep
                            slug={business.data.slug ?? ''}
                            productCount={data.productCount}
                            isSaving={updateStep.isPending}
                            onReviewed={async () => {
                                if (await mark('review', 'done'))
                                    setSelected(stepAfter(data, 'review'))
                            }}
                            onSkip={async () => {
                                if (await mark('review', 'skipped'))
                                    setSelected(stepAfter(data, 'review'))
                            }}
                        />
                    )}
                    {current === 'share' && (
                        <ShareSetupStep
                            setup={data}
                            businessName={name}
                            slug={business.data.slug ?? ''}
                            qrCodeToken={business.data.qrCodeToken}
                            isSaving={updateStep.isPending}
                            onGoTo={setSelected}
                            onFinish={async () => {
                                if (await mark('share', 'done')) {
                                    requestNavTour(business.data?.id)
                                    router.push('/dashboard')
                                }
                            }}
                        />
                    )}
                </section>
            </div>
        </main>
    )
}

function SetupGuideSkeleton() {
    return (
        <main
            aria-busy="true"
            aria-label="Cargando tus primeros pasos"
            className="mx-auto max-w-[1180px] animate-pulse px-5 py-8 motion-reduce:animate-none sm:px-8 lg:px-10 lg:py-10"
        >
            <div className="border-b border-[#DCE5F3] pb-6">
                <div className="h-3 w-40 rounded bg-[#E3EAF4]" />
                <div className="mt-3 h-9 w-full max-w-md rounded-lg bg-[#E3EAF4]" />
                <div className="mt-3 h-4 w-full max-w-lg rounded bg-[#EEF2F8]" />
            </div>
            <div className="mt-6 grid gap-6 lg:grid-cols-[250px_minmax(0,1fr)]">
                <div className="grid grid-cols-4 gap-1.5 lg:grid-cols-1">
                    {[0, 1, 2, 3].map((item) => (
                        <div key={item} className="h-14 rounded-xl bg-[#EEF2F8]" />
                    ))}
                </div>
                <div className="h-80 rounded-[24px] bg-[#EEF2F8]" />
            </div>
        </main>
    )
}
