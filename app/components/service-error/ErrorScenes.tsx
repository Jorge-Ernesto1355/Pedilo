'use client'

import type { CSSProperties, ReactNode } from 'react'
import { useId } from 'react'
import { Store, UtensilsCrossed, type LucideIcon } from 'lucide-react'

/**
 * Escenas animadas para cuando una sección no logra hablar con el servidor. Cada página cuenta
 * su propia historia (la impresora de comandas se atora, el cajón de la caja sale vacío…) con
 * la misma paleta y el mismo ritmo. Las animaciones viven en globals.css (prefijo `se-`) y se
 * apagan solas con «reducir movimiento»: cada escena se ve completa en reposo.
 */
export type ErrorSceneName =
    | 'overview'
    | 'tables'
    | 'orders'
    | 'inventory'
    | 'products'
    | 'sales'
    | 'customers'
    | 'discounts'
    | 'achievements'
    | 'generic'
    | 'unexpected'

const BLUE = '#2451C5'
const NAVY = '#1E40AF'
const INK = '#12234A'
const TINT = '#EAF0FF'
const LINE = '#DCE5F3'
const DASH = '#AFC2E6'

type Vars = CSSProperties & Record<`--${string}`, string>

export function Floor({ rx = 112 }: { rx?: number }) {
    return <ellipse cx="180" cy="188" rx={rx} ry="6" fill="#E3EAF5" />
}

/** Etiqueta ámbar con un punto que late: el estado de la sección en dos palabras. */
export function StatusPill({ x, y, label }: { x: number; y: number; label: string }) {
    const width = 30 + label.length * 6.1
    return (
        <g className="se-fb se-pill">
            <rect
                x={x}
                y={y}
                width={width}
                height="24"
                rx="12"
                fill="#FFF3E8"
                stroke="#F3D2B0"
                strokeWidth="1.5"
            />
            <circle cx={x + 13} cy={y + 12} r="3.5" fill="#C46A11" className="se-blink" />
            <text
                x={x + 23}
                y={y + 16}
                fontSize="10.5"
                fontWeight="700"
                fill="#9A520B"
                style={{ fontFamily: 'inherit' }}
            >
                {label}
            </text>
        </g>
    )
}

/** Resumen: las barras suben, la tendencia se dibuja… y todo se desploma sin datos. */
function OverviewScene() {
    const bars = [40, 62, 50, 80, 58, 88]
    return (
        <>
            <Floor rx={124} />
            <rect x="36" y="20" width="288" height="160" rx="22" fill="white" stroke={LINE} strokeWidth="2" />
            <rect x="58" y="40" width="70" height="8" rx="4" fill={LINE} />
            <rect x="58" y="55" width="44" height="12" rx="6" fill="#C9D6EE" />
            <line x1="58" y1="160" x2="302" y2="160" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
            {bars.map((height, index) => (
                <rect
                    key={index}
                    x={62 + index * 38}
                    y={160 - height}
                    width="24"
                    height={height}
                    rx="6"
                    fill={index === bars.length - 1 ? NAVY : TINT}
                    stroke={index === bars.length - 1 ? NAVY : '#C9D6EE'}
                    strokeWidth="1.5"
                    className="se-fb se-bar"
                    style={{ '--i': String(index) } as Vars}
                />
            ))}
            <path
                d="M74 110 L112 88 L150 100 L188 70 L226 92 L264 62"
                stroke={BLUE}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                className="se-trend"
                pathLength={1}
            />
            <StatusPill x={224} y={34} label="Sin datos" />
        </>
    )
}

/** Mesas: las sillas se acercan y se alejan de una mesa que no termina de cargar. */
function TablesScene() {
    const chairs: Array<{ x: number; y: number; w: number; h: number; dx: string; dy: string }> = [
        { x: 160, y: 34, w: 40, h: 18, dx: '0px', dy: '-7px' },
        { x: 160, y: 158, w: 40, h: 18, dx: '0px', dy: '7px' },
        { x: 98, y: 85, w: 18, h: 40, dx: '-7px', dy: '0px' },
        { x: 244, y: 85, w: 18, h: 40, dx: '7px', dy: '0px' },
    ]
    return (
        <>
            <circle
                cx="180"
                cy="105"
                r="82"
                stroke={DASH}
                strokeWidth="2"
                strokeDasharray="6 9"
                fill="none"
                className="se-fb se-orbit"
            />
            {chairs.map((chair, index) => (
                <rect
                    key={index}
                    x={chair.x}
                    y={chair.y}
                    width={chair.w}
                    height={chair.h}
                    rx="8"
                    fill={TINT}
                    stroke={BLUE}
                    strokeWidth="2.5"
                    className="se-fb se-chair"
                    style={{ '--dx': chair.dx, '--dy': chair.dy, '--i': String(index) } as Vars}
                />
            ))}
            <circle cx="180" cy="105" r="46" fill="white" stroke={BLUE} strokeWidth="3" />
            <circle cx="180" cy="105" r="34" fill="none" stroke={LINE} strokeWidth="2" />
            <text
                x="180"
                y="115"
                textAnchor="middle"
                fontSize="28"
                fontWeight="700"
                fill={DASH}
                className="se-blink-soft"
                style={{ fontFamily: 'inherit' }}
            >
                ?
            </text>
            <StatusPill x={250} y={14} label="Sin conexión" />
        </>
    )
}

/** Pedidos: la impresora de comandas intenta sacar el ticket, se atora y lo regresa. */
function OrdersScene() {
    const clipId = useId()
    // Ticket con borde de corte en zigzag: 12 dientes de 8 px.
    const teeth = Array.from({ length: 12 }, () => 'l4 -6 l4 6').join(' ')
    return (
        <>
            <defs>
                <clipPath id={clipId}>
                    <rect x="0" y="0" width="360" height="116" />
                </clipPath>
            </defs>
            <Floor rx={100} />
            <g clipPath={`url(#${clipId})`}>
                <g className="se-ticket">
                    <path
                        d={`M132 140 V40 ${teeth} V140 Z`}
                        fill="white"
                        stroke={LINE}
                        strokeWidth="2"
                        strokeLinejoin="round"
                    />
                    <rect x="146" y="54" width="44" height="7" rx="3.5" fill={INK} opacity=".75" />
                    <rect x="146" y="70" width="68" height="6" rx="3" fill={LINE} />
                    <rect x="146" y="83" width="52" height="6" rx="3" fill={LINE} />
                    <rect x="146" y="96" width="60" height="6" rx="3" fill={LINE} />
                    <line x1="146" y1="110" x2="214" y2="110" stroke={DASH} strokeWidth="2" strokeDasharray="3 4" />
                </g>
            </g>
            <g className="se-fb se-printer">
                <rect x="96" y="112" width="168" height="66" rx="18" fill={NAVY} />
                <rect x="118" y="110" width="124" height="10" rx="5" fill={INK} />
                <rect x="116" y="140" width="64" height="8" rx="4" fill="white" opacity=".22" />
                <rect x="116" y="154" width="40" height="8" rx="4" fill="white" opacity=".14" />
                <circle cx="238" cy="150" r="6" fill="#F5A524" className="se-blink" />
            </g>
            <StatusPill x={252} y={30} label="En pausa" />
        </>
    )
}

/** Inventario: el lector recorre los estantes sin poder contar; una caja se tambalea. */
function InventoryScene() {
    const box = (x: number, y: number, w: number, h: number, key: string) => (
        <g key={key}>
            <rect x={x} y={y} width={w} height={h} rx="6" fill={TINT} stroke={BLUE} strokeWidth="2.5" />
            <rect x={x + w / 2 - 4} y={y} width="8" height={h * 0.45} fill="#C9D6EE" />
        </g>
    )
    return (
        <>
            <Floor rx={128} />
            <rect x="52" y="98" width="256" height="8" rx="4" fill="#C9D6EE" />
            <rect x="52" y="168" width="256" height="8" rx="4" fill="#C9D6EE" />
            {box(72, 54, 54, 44, 'a')}
            {box(136, 64, 44, 34, 'b')}
            {box(200, 60, 64, 38, 'c')}
            <g className="se-fb se-teeter">{box(214, 30, 36, 30, 'd')}</g>
            {box(84, 124, 62, 44, 'e')}
            {box(156, 132, 46, 36, 'f')}
            {box(214, 120, 64, 48, 'g')}
            <g className="se-scan">
                <rect x="58" y="24" width="3" height="150" rx="1.5" fill="#F5A524" />
                <rect x="54" y="24" width="11" height="150" rx="5" fill="#F5A524" opacity=".14" />
            </g>
            <StatusPill x={254} y={4} label="Sin conteo" />
        </>
    )
}

/** Productos: la campana se levanta… y el plato sigue vacío. */
function ProductsScene() {
    return (
        <>
            <Floor rx={108} />
            <ellipse cx="180" cy="160" rx="104" ry="16" fill="white" stroke={LINE} strokeWidth="2" />
            <ellipse cx="180" cy="158" rx="74" ry="10" fill="none" stroke="#E8EEF6" strokeWidth="2" />
            <text
                x="180"
                y="154"
                textAnchor="middle"
                fontSize="22"
                fontWeight="700"
                fill={DASH}
                style={{ fontFamily: 'inherit' }}
            >
                ?
            </text>
            <g className="se-fb se-cloche">
                <path
                    d="M100 156 a80 80 0 0 1 160 0 Z"
                    fill={TINT}
                    stroke={BLUE}
                    strokeWidth="3"
                    strokeLinejoin="round"
                />
                <path
                    d="M124 132 a58 58 0 0 1 40 -40"
                    stroke="white"
                    strokeWidth="5"
                    strokeLinecap="round"
                    fill="none"
                    opacity=".85"
                />
                <rect x="166" y="66" width="28" height="12" rx="6" fill={NAVY} />
            </g>
            <StatusPill x={246} y={14} label="Sin catálogo" />
        </>
    )
}

/** Ventas: la pantalla de la caja parpadea en blanco y el cajón sale sin nada. */
function SalesScene() {
    return (
        <>
            <Floor rx={104} />
            <g className="se-drawer">
                <rect x="102" y="146" width="156" height="30" rx="8" fill="white" stroke={BLUE} strokeWidth="2.5" />
                {[141, 180, 219].map((x) => (
                    <line key={x} x1={x} y1="152" x2={x} y2="170" stroke={LINE} strokeWidth="2" />
                ))}
                <rect x="166" y="170" width="28" height="4" rx="2" fill={DASH} />
            </g>
            <rect x="92" y="92" width="176" height="64" rx="14" fill={NAVY} />
            {[0, 1, 2].map((column) =>
                [0, 1].map((row) => (
                    <rect
                        key={`${column}-${row}`}
                        x={112 + column * 26}
                        y={104 + row * 20}
                        width="18"
                        height="12"
                        rx="4"
                        fill="white"
                        opacity=".2"
                    />
                )),
            )}
            <rect x="196" y="104" width="54" height="32" rx="8" fill="white" opacity=".12" />
            <rect x="116" y="38" width="128" height="46" rx="12" fill={INK} />
            <rect x="172" y="84" width="16" height="10" fill={INK} />
            <text
                x="180"
                y="68"
                textAnchor="middle"
                fontSize="18"
                fontWeight="700"
                fill="#8FB0FF"
                className="se-blink-soft"
                style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
            >
                $ --.--
            </text>
            <g className="se-fb se-coin">
                <circle cx="300" cy="150" r="14" fill="#F7CF5E" stroke="#C99520" strokeWidth="2.5" />
                <text
                    x="300"
                    y="155"
                    textAnchor="middle"
                    fontSize="14"
                    fontWeight="800"
                    fill="#9A6A0B"
                    style={{ fontFamily: 'inherit' }}
                >
                    $
                </text>
            </g>
            <StatusPill x={10} y={14} label="Sin datos" />
        </>
    )
}

/** Clientes: la lupa busca entre las tarjetas y no logra leer a nadie. */
function CustomersScene() {
    return (
        <>
            <Floor rx={124} />
            <path
                d="M84 92 H276"
                stroke={DASH}
                strokeWidth="3"
                strokeDasharray="6 8"
                strokeLinecap="round"
                className="se-flow"
            />
            {[84, 180, 276].map((cx, index) => (
                <g
                    key={cx}
                    className="se-fb se-bob"
                    style={{ '--i': String(index) } as Vars}
                >
                    <circle cx={cx} cy="92" r="32" fill={index === 1 ? 'white' : TINT} stroke={BLUE} strokeWidth="2.5" />
                    <circle cx={cx} cy="84" r="10" fill={index === 1 ? DASH : '#C9D6EE'} />
                    <path
                        d={`M${cx - 17} 112 a17 15 0 0 1 34 0`}
                        fill={index === 1 ? DASH : '#C9D6EE'}
                    />
                </g>
            ))}
            <g className="se-magnify">
                <circle cx="180" cy="150" r="19" fill="white" fillOpacity=".7" stroke={INK} strokeWidth="4.5" />
                <line x1="194" y1="164" x2="210" y2="180" stroke={INK} strokeWidth="6" strokeLinecap="round" />
            </g>
            <StatusPill x={250} y={6} label="Sin lista" />
        </>
    )
}

/** Descuentos: la etiqueta de precio se columpia sin promociones que mostrar. */
function DiscountsScene() {
    return (
        <>
            <Floor rx={72} />
            <circle cx="180" cy="22" r="5" fill={INK} />
            <g className="se-swing">
                <path d="M180 22 L180 58" stroke={DASH} strokeWidth="2.5" strokeLinecap="round" />
                <path
                    d="M148 74 L172 54 Q180 48 188 54 L212 74 Q216 78 216 84 V160 Q216 168 208 168 H152 Q144 168 144 160 V84 Q144 78 148 74 Z"
                    fill="white"
                    stroke={BLUE}
                    strokeWidth="3"
                    strokeLinejoin="round"
                />
                <circle cx="180" cy="68" r="5" fill="#F5F8FC" stroke={BLUE} strokeWidth="2.5" />
                <rect
                    x="154"
                    y="88"
                    width="52"
                    height="70"
                    rx="8"
                    fill="none"
                    stroke={LINE}
                    strokeWidth="2"
                    strokeDasharray="4 5"
                />
                <text
                    x="180"
                    y="134"
                    textAnchor="middle"
                    fontSize="32"
                    fontWeight="800"
                    fill={BLUE}
                    style={{ fontFamily: 'inherit' }}
                >
                    %
                </text>
            </g>
            <StatusPill x={238} y={30} label="En pausa" />
        </>
    )
}

/** Logros: el sello baja una y otra vez, pero la tinta no alcanza a marcar. */
function AchievementsScene() {
    return (
        <>
            <Floor rx={124} />
            <rect x="64" y="100" width="232" height="78" rx="16" fill="white" stroke={LINE} strokeWidth="2" />
            {[108, 154, 200, 246].map((cx, index) =>
                index < 2 ? (
                    <g key={cx}>
                        <circle cx={cx} cy="139" r="17" fill={TINT} stroke={BLUE} strokeWidth="2.5" />
                        <path
                            d={`M${cx - 7} 139 l5 5 l9 -10`}
                            stroke={BLUE}
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            fill="none"
                        />
                    </g>
                ) : (
                    <circle
                        key={cx}
                        cx={cx}
                        cy="139"
                        r="17"
                        fill="none"
                        stroke={DASH}
                        strokeWidth="2"
                        strokeDasharray="4 4"
                    />
                ),
            )}
            <circle cx="200" cy="139" r="17" fill="#C9D6EE" className="se-fb se-ink" />
            <g className="se-stamp">
                <rect x="190" y="18" width="20" height="34" rx="10" fill={BLUE} />
                <rect x="178" y="50" width="44" height="16" rx="5" fill={NAVY} />
                <rect x="181" y="66" width="38" height="7" rx="3" fill={INK} />
            </g>
            <StatusPill x={10} y={14} label="Sin conexión" />
        </>
    )
}

/** Los tres pedazos del plato: contorno, filete interior y hacia dónde se separa cada uno. */
const SHARDS = [
    {
        d: 'M180.0 100.0 L181.9 82.1 L177.0 66.1 L183.5 50.1 L180.0 38.0 A62 62 0 0 1 233.7 131.0 L223.1 121.0 L207.0 118.9 L194.6 106.5 L180.0 100.0 Z',
        ring: 'M186.1 56.4 A44 44 0 0 1 220.8 116.5',
        dx: 10.4,
        dy: -6,
        rotate: '6deg',
    },
    {
        d: 'M180.0 100.0 L194.6 106.5 L207.0 118.9 L223.1 121.0 L233.7 131.0 A62 62 0 0 1 126.3 131.0 L135.6 120.7 L151.7 120.6 L164.6 107.2 L180.0 100.0 Z',
        ring: 'M214.7 127.1 A44 44 0 0 1 145.3 127.1',
        dx: 0,
        dy: 12,
        rotate: '-4deg',
    },
    {
        d: 'M180.0 100.0 L164.6 107.2 L151.7 120.6 L135.6 120.7 L126.3 131.0 A62 62 0 0 1 180.0 38.0 L183.5 50.1 L177.0 66.1 L181.9 82.1 L180.0 100.0 Z',
        ring: 'M139.2 116.5 A44 44 0 0 1 173.9 56.4',
        dx: -10.4,
        dy: -6,
        rotate: '-7deg',
    },
]

/**
 * Error inesperado (no un servidor caído): el plato se parte en tres, los pedazos se separan
 * y vuelven a juntarse; al cerrar, un halo azul dice que se está arreglando.
 */
function UnexpectedScene() {
    return (
        <>
            <Floor rx={96} />
            <circle cx="180" cy="100" r="62" fill="none" stroke={BLUE} strokeWidth="2" className="se-fb se-mend" />
            {SHARDS.map((shard, index) => (
                <g
                    key={index}
                    className="se-shard"
                    // En reposo los pedazos quedan un poco separados: se lee «roto» sin moverse.
                    transform={`translate(${shard.dx * 0.45} ${shard.dy * 0.45})`}
                    style={
                        {
                            '--dx': `${shard.dx}px`,
                            '--dy': `${shard.dy}px`,
                            '--rot': shard.rotate,
                        } as Vars
                    }
                >
                    <path d={shard.d} fill="white" stroke={BLUE} strokeWidth="3" strokeLinejoin="round" />
                    <path d={shard.ring} stroke={LINE} strokeWidth="2.5" strokeLinecap="round" fill="none" />
                </g>
            ))}
            <g className="se-fb se-crack-spark" stroke="#F5A524" strokeWidth="3" strokeLinecap="round">
                <line x1="180" y1="80" x2="180" y2="72" />
                <line x1="196" y1="108" x2="203" y2="112" />
                <line x1="164" y1="108" x2="157" y2="112" />
            </g>
            <path
                d="M64 66 V120 M58 66 V84 Q58 92 64 92 Q70 92 70 84 V66"
                stroke="#C9D6EE"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
            />
            <path
                d="M296 66 Q306 74 306 96 H298 V120"
                stroke="#C9D6EE"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
            />
            <StatusPill x={238} y={8} label="Error inesperado" />
        </>
    )
}

/** Cualquier otra sección: el enchufe de Pedilo intenta conectar con su ícono y saca chispa. */
function GenericScene({ icon: Icon = Store }: { icon?: LucideIcon }) {
    return (
        <>
            <Floor rx={130} />
            <g className="se-fb se-bob" style={{ '--i': '0' } as Vars}>
                <rect x="24" y="66" width="78" height="70" rx="20" fill={NAVY} />
                <UtensilsCrossed x="47" y="85" width="32" height="32" color="white" strokeWidth={2} />
            </g>
            <path
                d="M102 101 H158"
                stroke={DASH}
                strokeWidth="5"
                strokeDasharray="10 10"
                strokeLinecap="round"
                className="se-flow"
            />
            <g className="se-plug">
                <rect x="156" y="90" width="20" height="22" rx="5" fill={BLUE} />
                <rect x="176" y="94" width="9" height="3.5" rx="1.5" fill={BLUE} />
                <rect x="176" y="104.5" width="9" height="3.5" rx="1.5" fill={BLUE} />
            </g>
            <g className="se-fb se-spark" stroke="#F5A524" strokeWidth="3" strokeLinecap="round">
                <line x1="196" y1="86" x2="198" y2="80" />
                <line x1="204" y1="92" x2="210" y2="88" />
                <line x1="204" y1="110" x2="210" y2="114" />
                <line x1="196" y1="116" x2="198" y2="122" />
            </g>
            <rect x="208" y="89" width="16" height="24" rx="5" fill="white" stroke={DASH} strokeWidth="3" />
            <path d="M224 101 H254" stroke={DASH} strokeWidth="5" strokeLinecap="round" />
            <g className="se-fb se-bob" style={{ '--i': '2' } as Vars}>
                <rect x="254" y="56" width="84" height="90" rx="24" fill="white" stroke={LINE} strokeWidth="2" />
                <Icon x="274" y="79" width="44" height="44" color={BLUE} strokeWidth={1.75} />
            </g>
            <StatusPill x={10} y={10} label="Sin conexión" />
        </>
    )
}

const scenes: Record<Exclude<ErrorSceneName, 'generic'>, () => ReactNode> = {
    unexpected: UnexpectedScene,
    overview: OverviewScene,
    tables: TablesScene,
    orders: OrdersScene,
    inventory: InventoryScene,
    products: ProductsScene,
    sales: SalesScene,
    customers: CustomersScene,
    discounts: DiscountsScene,
    achievements: AchievementsScene,
}

export function ErrorScene({
    scene,
    icon,
    retrying = false,
    className = '',
}: {
    scene: ErrorSceneName
    /** Solo la escena general: el ícono de la sección. */
    icon?: LucideIcon
    /** Mientras se reintenta, todo se mueve un poco más rápido. */
    retrying?: boolean
    className?: string
}) {
    const Scene = scene === 'generic' ? null : scenes[scene]
    return (
        <svg
            viewBox="0 0 360 200"
            fill="none"
            aria-hidden="true"
            data-scene={scene}
            className={`se-scene overflow-visible ${retrying ? 'se-retrying' : ''} ${className}`}
        >
            {Scene ? <Scene /> : <GenericScene icon={icon} />}
        </svg>
    )
}
