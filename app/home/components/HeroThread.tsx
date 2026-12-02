'use client'

import { Bike, Check, CheckCheck, Stamp } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

// Conversación de ejemplo (datos de demostración). Los mensajes sueltos aparecen primero y
// se atenúan cuando llega el pedido ordenado por Pedilo: es el momento central de la portada.
const looseMessages = [
    { text: 'Hola, ¿qué tienen hoy?', time: '12:36' },
    { text: '¿Me mandas foto del menú?', time: '12:37' },
    { text: '¿Cuánto cobran de envío a la Del Valle?', time: '12:37' },
]

const orderLines = [
    { label: '2 × BBQ Bacon', amount: '$318' },
    { label: '1 × Papas · extra queso', amount: '$64' },
    { label: 'Envío · 3.2 km', amount: '$35' },
]

export default function HeroThread() {
    const ref = useRef<HTMLElement>(null)
    // Se renderiza en pausa y arranca al entrar en pantalla (en móvil el chat queda abajo del pliegue).
    const [waiting, setWaiting] = useState(true)

    useEffect(() => {
        const node = ref.current
        if (!node || typeof IntersectionObserver === 'undefined') {
            setWaiting(false)
            return
        }
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (entry.isIntersecting) {
                    setWaiting(false)
                    observer.disconnect()
                }
            },
            { threshold: 0.35 },
        )
        observer.observe(node)
        return () => observer.disconnect()
    }, [])

    return (
        <figure
            ref={ref}
            data-wait={waiting ? '' : undefined}
            className="home-thread relative mx-auto flex w-full max-w-[500px] flex-col overflow-hidden rounded-[22px] border border-[#dce5f3] bg-white"
            aria-label="Ejemplo: un chat de WhatsApp de La Esquina que termina en un pedido completo"
        >
            <div className="flex items-center gap-3 border-b border-[#e8eef7] px-5 py-4">
                <span className="grid size-10 place-items-center rounded-full bg-[#eaf0ff] font-display text-sm font-semibold text-[#2451c5]">
                    LE
                </span>
                <div className="min-w-0">
                    <p className="text-[15px] font-bold leading-tight">La Esquina</p>
                    <p className="text-xs text-[#65738a]">WhatsApp del negocio</p>
                </div>
                <span className="ml-auto font-mono text-xs text-[#8996a9]">12:41</span>
            </div>

            <div className="flex flex-1 flex-col gap-2 bg-[#f5f8fc] px-4 py-5 sm:px-5">
                {looseMessages.map((message, index) => (
                    <p
                        key={message.text}
                        className="home-thread-loose max-w-[82%] rounded-[14px] rounded-tl-[4px] border border-[#e3e9f3] bg-white px-3.5 py-2.5 text-[15px] leading-snug text-[#34425f]"
                        style={{ '--i': index } as React.CSSProperties}
                    >
                        {message.text}
                        <span className="ml-2 whitespace-nowrap align-baseline font-mono text-[11px] text-[#4a5878]">
                            {message.time}
                        </span>
                    </p>
                ))}

                <p
                    className="home-thread-reply max-w-[85%] self-end rounded-[14px] rounded-tr-[4px] bg-[#e4f4e9] px-3.5 py-2.5 text-[15px] leading-snug text-[#173b25]"
                    style={{ '--i': 3 } as React.CSSProperties}
                >
                    Aquí está el menú{' '}
                    <span className="font-semibold underline decoration-[#23814c]/40 underline-offset-2">
                        pedilo.mx/la-esquina
                    </span>
                    <span className="ml-2 inline-flex items-center gap-1 whitespace-nowrap align-baseline font-mono text-[11px] text-[#2f6b45]">
                        12:38
                        <CheckCheck className="size-3.5 text-[#2451c5]" aria-label="Leído" />
                    </span>
                </p>

                <div className="home-thread-order mt-2 rounded-[16px] border-2 border-[#2451c5]! bg-white p-4 sm:p-5">
                    <div className="flex items-center justify-between text-[13px] font-semibold text-[#2451c5]">
                        <span>
                            Pedido <span className="font-mono">#1042</span>
                        </span>
                        <span>A domicilio</span>
                    </div>
                    <p className="mt-2 font-display text-xl font-semibold tracking-[-0.03em]">
                        Ana López
                    </p>
                    <p className="text-xs text-[#65738a]">Calle Roble 214, Del Valle</p>
                    <dl className="mt-3 space-y-1.5 text-[14px] text-[#34425f]">
                        {orderLines.map((line) => (
                            <div key={line.label} className="flex justify-between gap-4">
                                <dt>{line.label}</dt>
                                <dd className="tabular-nums">{line.amount}</dd>
                            </div>
                        ))}
                        <div className="flex justify-between gap-4 border-t border-[#dce5f3] pt-2.5 text-base font-bold text-[#12234a]">
                            <dt>Total</dt>
                            <dd className="tabular-nums">$417</dd>
                        </div>
                    </dl>
                </div>

                <ul className="mt-1 space-y-1.5 text-[13px] font-semibold">
                    <li
                        className="home-thread-status flex items-center gap-2 text-[#34425f]"
                        style={{ '--i': 0 } as React.CSSProperties}
                    >
                        <Check className="size-4 text-[#2451c5]" aria-hidden="true" /> Aceptado y en
                        preparación
                    </li>
                    <li
                        className="home-thread-status flex items-center gap-2 text-[#34425f]"
                        style={{ '--i': 1 } as React.CSSProperties}
                    >
                        <Bike className="size-4 text-[#2451c5]" aria-hidden="true" /> En camino con
                        Luis
                    </li>
                    <li
                        className="home-thread-status flex items-center gap-2 text-[#34425f]"
                        style={{ '--i': 2 } as React.CSSProperties}
                    >
                        <Stamp className="size-4 text-[#2451c5]" aria-hidden="true" /> Ana ganó un
                        sello · 7 de 8
                    </li>
                </ul>
            </div>
        </figure>
    )
}
