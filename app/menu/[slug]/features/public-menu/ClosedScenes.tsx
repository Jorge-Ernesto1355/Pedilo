'use client'

import type { CSSProperties } from 'react'
import { Store } from 'lucide-react'
import { Floor, StatusPill } from '@/app/components/service-error/ErrorScenes'

/**
 * Escenas del menú público cuando no se reciben pedidos, con el mismo lenguaje que las de error
 * (app/components/service-error/ErrorScenes.tsx): misma paleta, misma etiqueta ámbar y el mismo
 * ritmo. Las animaciones viven en globals.css (prefijo `cr-`, y algunas `se-` compartidas) y se
 * apagan con «reducir movimiento»: en reposo cada escena se ve completa.
 */
export type ClosedSceneName = 'closed' | 'paused'

const BLUE = '#2451C5'
const NAVY = '#1E40AF'
const INK = '#12234A'
const TINT = '#EAF0FF'
const LINE = '#DCE5F3'
const DASH = '#AFC2E6'

type Vars = CSSProperties & Record<`--${string}`, string>

/** Toldo a rayas: ocho gajos que terminan en onda. */
function Awning() {
    return (
        <g stroke={BLUE} strokeWidth="2" strokeLinejoin="round">
            {Array.from({ length: 8 }, (_, index) => {
                const x = 76 + index * 26
                return (
                    <path
                        key={index}
                        d={`M${x} 40 H${x + 26} V56 a13 11 0 0 1 -26 0 Z`}
                        fill={index % 2 === 0 ? BLUE : 'white'}
                    />
                )
            })}
        </g>
    )
}

function ShopWindow({ x }: { x: number }) {
    return (
        <g>
            <rect x={x} y="84" width="50" height="50" rx="6" fill={TINT} stroke={DASH} strokeWidth="2" />
            <path
                d={`M${x + 12} ${120} L${x + 26} ${100} M${x + 22} ${124} L${x + 34} ${108}`}
                stroke="white"
                strokeWidth="3"
                strokeLinecap="round"
            />
        </g>
    )
}

/** Cerrado por horario: el letrero de la puerta se mece y el reloj avanza hacia la apertura. */
function ClosedHoursScene() {
    // Tienda y reloj juntos quedan centrados en la escena.
    return (
        <g transform="translate(-22 0)">
            <Floor rx={124} />
            <rect x="84" y="56" width="192" height="130" rx="6" fill="white" stroke={LINE} strokeWidth="2" />
            <Awning />
            <ShopWindow x={98} />
            <ShopWindow x={212} />
            {/* Puerta */}
            <rect x="156" y="84" width="48" height="102" rx="6" fill="white" stroke={BLUE} strokeWidth="2.5" />
            <rect x="163" y="92" width="34" height="44" rx="4" fill={TINT} />
            <circle cx="196" cy="152" r="2.6" fill={BLUE} />
            {/* Letrero colgado de un clavo: se mece desde ahí. */}
            {/* fill-box: gira desde el centro de arriba de su propia caja (el clavo). */}
            <g className="se-fb cr-sign" style={{ transformOrigin: '50% 0%' } as Vars}>
                <path
                    d="M180 96 L163 111 M180 96 L197 111"
                    stroke={INK}
                    strokeWidth="1.5"
                    strokeLinecap="round"
                />
                <rect x="153" y="110" width="54" height="22" rx="4" fill="#FFF3E8" stroke="#E9A55A" strokeWidth="1.5" />
                <text
                    x="180"
                    y="124"
                    textAnchor="middle"
                    fontSize="8"
                    fontWeight="800"
                    letterSpacing=".04em"
                    fill="#9A520B"
                    style={{ fontFamily: 'inherit' }}
                >
                    CERRADO
                </text>
            </g>
            <circle cx="180" cy="96" r="2.2" fill={INK} />
            {/* Reloj: el minutero gira; la hora espera. */}
            <g className="se-fb se-bob" style={{ '--i': '1' } as Vars}>
                <circle cx="304" cy="32" r="20" fill="white" stroke={BLUE} strokeWidth="2.5" />
                {[0, 90, 180, 270].map((angle) => (
                    <line
                        key={angle}
                        x1="304"
                        y1="16.5"
                        x2="304"
                        y2="20"
                        stroke={DASH}
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        transform={`rotate(${angle} 304 32)`}
                    />
                ))}
                <line x1="304" y1="32" x2="295.5" y2="32" stroke={INK} strokeWidth="3" strokeLinecap="round" />
                <line
                    x1="304"
                    y1="32"
                    x2="304"
                    y2="19"
                    stroke={BLUE}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    className="se-fb cr-hand"
                    style={{ transformOrigin: '50% 100%' } as Vars}
                />
                <circle cx="304" cy="32" r="2.5" fill={INK} />
            </g>
        </g>
    )
}

/** Pedidos en pausa: el pedido sale del teléfono, se detiene en la pausa y vuelve a esperar. */
function PausedScene() {
    return (
        <>
            <Floor rx={132} />
            {/* Teléfono con el menú */}
            <g className="se-fb se-bob" style={{ '--i': '0' } as Vars}>
                <rect x="30" y="40" width="80" height="136" rx="16" fill="white" stroke={LINE} strokeWidth="2" />
                <rect x="57" y="48" width="26" height="4" rx="2" fill={LINE} />
                {[0, 1, 2, 3].map((row) => (
                    <g key={row}>
                        <rect x="41" y={62 + row * 23} width="15" height="15" rx="4" fill={TINT} />
                        <rect x="61" y={64 + row * 23} width="38" height="5" rx="2.5" fill="#C9D6EE" />
                        <rect x="61" y={73 + row * 23} width="22" height="4" rx="2" fill={LINE} />
                    </g>
                ))}
                <rect x="41" y="156" width="58" height="11" rx="5.5" fill={NAVY} opacity=".3" />
            </g>
            {/* Camino del pedido: corre hasta la pausa y del otro lado queda quieto. */}
            <path
                d="M114 108 H152"
                stroke={DASH}
                strokeWidth="4"
                strokeDasharray="8 10"
                strokeLinecap="round"
                className="se-flow"
            />
            <path d="M208 108 H246" stroke={LINE} strokeWidth="4" strokeDasharray="8 10" strokeLinecap="round" />
            <g className="cr-ticket">
                <rect x="112" y="72" width="28" height="22" rx="5" fill="white" stroke={BLUE} strokeWidth="2" />
                <rect x="118" y="79" width="16" height="3" rx="1.5" fill={DASH} />
                <rect x="118" y="85" width="10" height="3" rx="1.5" fill={LINE} />
            </g>
            {/* Pausa */}
            <circle cx="180" cy="108" r="25" fill="none" stroke="#F3D2B0" strokeWidth="2" className="se-fb cr-ring" />
            <circle cx="180" cy="108" r="21" fill="#FFF3E8" stroke="#E9A55A" strokeWidth="2" />
            <rect x="172" y="99" width="5.5" height="18" rx="2" fill="#C46A11" />
            <rect x="182.5" y="99" width="5.5" height="18" rx="2" fill="#C46A11" />
            {/* Restaurante */}
            <g className="se-fb se-bob" style={{ '--i': '2' } as Vars}>
                <rect x="250" y="62" width="84" height="90" rx="22" fill="white" stroke={LINE} strokeWidth="2" />
                <Store x="270" y="85" width="44" height="44" color={BLUE} strokeWidth={1.75} />
            </g>
            <StatusPill x={238} y={20} label="En pausa" />
        </>
    )
}

export function ClosedScene({
    scene,
    className = '',
}: {
    scene: ClosedSceneName
    className?: string
}) {
    return (
        <svg
            viewBox="0 0 360 200"
            fill="none"
            aria-hidden="true"
            data-scene={scene}
            className={`se-scene overflow-visible ${className}`}
        >
            {scene === 'paused' ? <PausedScene /> : <ClosedHoursScene />}
        </svg>
    )
}
