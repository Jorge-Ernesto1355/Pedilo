'use client'

import { useState } from 'react'
import { ServiceErrorState } from '@/app/components/service-error/ServiceErrorState'
import {
    errorScreens,
    genericErrorScreen,
    unexpectedErrorScreen,
} from '@/app/components/service-error/errorScreens'

// Primero el error boundary general; luego cada sección y la escena de servidor genérica.
const screens = [unexpectedErrorScreen, ...errorScreens, genericErrorScreen]
const buttonLabels: Record<string, string> = {
    unexpected: 'Algo salió mal (general)',
    generic: 'Sin conexión (genérica)',
}

type Frame = 'section' | 'page'
type Width = 'full' | 'phone'

/** Cambia de pantalla, de contexto y de ancho sin tener que tumbar el servidor. */
export function ErrorScreensPreview() {
    const [screenId, setScreenId] = useState(screens[0]!.id)
    const [frame, setFrame] = useState<Frame>('section')
    const [width, setWidth] = useState<Width>('full')
    const screen = screens.find((item) => item.id === screenId) ?? genericErrorScreen
    // El reintento tarda un poco para ver el estado «Reintentando…» y la escena acelerada.
    const retry = () => new Promise((resolve) => window.setTimeout(resolve, 2_000))

    return (
        <main className="min-h-screen bg-[#EEF2F8] px-4 py-6 text-[#12234A] sm:px-8">
            <header className="mx-auto max-w-6xl">
                <p className="text-xs font-bold uppercase tracking-[.16em] text-[#2451C5]">
                    Vista previa temporal
                </p>
                <h1 className="mt-1 font-display text-2xl tracking-[-.04em]">
                    Pantallas de error por sección
                </h1>
                <p className="mt-1 text-sm text-[#65738A]">
                    Así se ve cada página cuando el servidor no responde. «Intentar de nuevo»
                    simula un reintento de 2 segundos.
                </p>

                <div
                    role="group"
                    aria-label="Pantalla"
                    className="mt-5 flex flex-wrap gap-2"
                    data-cy="error-screen-picker"
                >
                    {screens.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setScreenId(item.id)}
                            aria-pressed={item.id === screenId}
                            data-screen={item.id}
                            className={`min-h-10 rounded-xl border px-3.5 text-sm font-bold transition ${
                                item.id === screenId
                                    ? 'border-[#1E40AF] bg-[#1E40AF] text-white'
                                    : 'border-[#D7E1EF] bg-white text-[#243556] hover:border-[#B8C8E5]'
                            }`}
                        >
                            {buttonLabels[item.id] ?? item.label}
                        </button>
                    ))}
                </div>

                <div className="mt-3 flex flex-wrap gap-4 text-sm">
                    <Toggle
                        label="Contexto"
                        value={frame}
                        options={[
                            ['section', 'Dentro de la página'],
                            ['page', 'Pantalla completa'],
                        ]}
                        onChange={setFrame}
                    />
                    <Toggle
                        label="Ancho"
                        value={width}
                        options={[
                            ['full', 'Escritorio'],
                            ['phone', 'Celular (390 px)'],
                        ]}
                        onChange={setWidth}
                    />
                </div>
            </header>

            <div
                className={`mx-auto mt-6 overflow-hidden rounded-[28px] border border-[#D7E1EF] bg-[#F5F8FC] shadow-[0_20px_50px_-30px_rgba(19,49,117,.35)] ${width === 'phone' ? 'max-w-[390px]' : 'max-w-6xl'}`}
            >
                {frame === 'section' ? (
                    <div className="px-5 py-8 sm:px-8">
                        <p className="text-sm text-[#65738A]">Dashboard</p>
                        <h2 className="mb-6 mt-1 font-display text-3xl tracking-[-.05em]">
                            {screen.label}
                        </h2>
                        <ServiceErrorState key={screen.id} screen={screen} onRetry={retry} />
                    </div>
                ) : (
                    <div className="grid min-h-[640px] place-items-center px-5 py-10">
                        <ServiceErrorState
                            key={screen.id}
                            screen={screen}
                            headingLevel="h1"
                            onRetry={retry}
                            className="w-full max-w-4xl"
                            secondaryAction={
                                <span className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#D7E1EF] px-4 py-2.5 text-sm font-bold text-[#2451C5]">
                                    Ir al resumen
                                </span>
                            }
                        />
                    </div>
                )}
            </div>
        </main>
    )
}

function Toggle<T extends string>({
    label,
    value,
    options,
    onChange,
}: {
    label: string
    value: T
    options: Array<[T, string]>
    onChange: (value: T) => void
}) {
    return (
        <div role="group" aria-label={label} className="flex items-center gap-2">
            <span className="font-semibold text-[#65738A]">{label}:</span>
            {options.map(([option, text]) => (
                <button
                    key={option}
                    type="button"
                    onClick={() => onChange(option)}
                    aria-pressed={value === option}
                    className={`min-h-9 rounded-lg px-3 font-semibold transition ${
                        value === option
                            ? 'bg-white text-[#1E40AF] ring-1 ring-[#B8C8E5]'
                            : 'text-[#53647D] hover:bg-white/60'
                    }`}
                >
                    {text}
                </button>
            ))}
        </div>
    )
}
