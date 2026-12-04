import { forwardRef } from 'react'
import { Armchair, Bike, CalendarHeart, Gift, Stamp, type LucideIcon } from 'lucide-react'
import type { MomentGlyph } from './achievementFormat'

export type SealState = 'earned' | 'next' | 'locked'

const GLYPHS: Record<MomentGlyph, LucideIcon> = {
    delivery: Bike,
    stamp: Stamp,
    reward: Gift,
    table: Armchair,
    year: CalendarHeart,
}

const PALETTE: Record<SealState, { perforation: string; disk: string; ring: string; ink: string }> =
    {
        earned: {
            perforation: '#2451C5',
            disk: '#2451C5',
            ring: 'rgb(255 255 255 / 0.45)',
            ink: '#FFFFFF',
        },
        next: { perforation: '#C9D7EA', disk: '#FFFFFF', ring: '#DCE5F3', ink: '#12234A' },
        locked: { perforation: '#DCE5F3', disk: '#F5F8FC', ring: '#DCE5F3', ink: '#8996A9' },
    }

const ARC_RADIUS = 47
const ARC_LENGTH = 2 * Math.PI * ARC_RADIUS

/**
 * Sello de la libreta de logros: borde perforado como estampilla, disco y anillo interior.
 * Ganado = tinta Pedilo; siguiente = blanco con el avance en el borde; pendiente = papel.
 */
export const AchievementSeal = forwardRef<
    SVGSVGElement,
    {
        state: SealState
        label?: string
        glyph?: MomentGlyph | null
        /** 0–1, solo en el estado "next". */
        progress?: number
        size?: number
        className?: string
        title?: string
    }
>(function AchievementSeal(
    { state, label, glyph, progress = 0, size = 72, className, title },
    ref,
) {
    const palette = PALETTE[state]
    const Glyph = glyph ? GLYPHS[glyph] : null
    const text = label ?? ''
    const fontSize = text.length <= 2 ? 27 : text.length === 3 ? 23 : text.length === 4 ? 19 : 16
    const clamped = Math.min(1, Math.max(0, progress))

    return (
        <svg
            ref={ref}
            viewBox="0 0 100 100"
            width={size}
            height={size}
            role={title ? 'img' : undefined}
            aria-label={title}
            aria-hidden={title ? undefined : true}
            className={className}
            style={state === 'earned' ? { transform: 'rotate(-4deg)' } : undefined}
        >
            <circle
                cx="50"
                cy="50"
                r={ARC_RADIUS}
                fill="none"
                stroke={palette.perforation}
                strokeWidth={state === 'earned' ? 3 : 2}
                strokeDasharray="2.2 3.2"
                strokeLinecap="round"
            />
            {state === 'next' && clamped > 0 && (
                <circle
                    cx="50"
                    cy="50"
                    r={ARC_RADIUS}
                    fill="none"
                    stroke="#2451C5"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={`${Math.max(clamped * ARC_LENGTH, 2)} ${ARC_LENGTH}`}
                    transform="rotate(-90 50 50)"
                />
            )}
            <circle
                cx="50"
                cy="50"
                r="41"
                fill={palette.disk}
                stroke={state === 'locked' ? '#DCE5F3' : 'none'}
                strokeWidth="1"
            />
            <circle
                cx="50"
                cy="50"
                r="35"
                fill="none"
                stroke={palette.ring}
                strokeWidth="1.2"
                strokeDasharray={state === 'locked' ? '3 3' : undefined}
            />
            {Glyph ? (
                <Glyph x={31} y={31} width={38} height={38} color={palette.ink} strokeWidth={2} />
            ) : (
                <text
                    x="50"
                    y="50"
                    dy="0.35em"
                    textAnchor="middle"
                    fill={palette.ink}
                    fontSize={fontSize}
                    fontWeight={600}
                    style={{
                        fontFamily: 'var(--font-ibm-plex-mono), ui-monospace, monospace',
                        letterSpacing: '-0.04em',
                    }}
                >
                    {text}
                </text>
            )}
        </svg>
    )
})
