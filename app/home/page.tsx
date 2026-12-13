import { Check, QrCode } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import LogoPedilo from '../../public/logoPediloSinfondo.png'
import FaqList from './components/FaqList'
import MenuScanShowcase from './components/menu-scan/MenuScanShowcase'
import HeroThread from './components/HeroThread'
import KitchenDemo from './components/KitchenDemo'
import OrderRail from './components/OrderRail'
import RotatingQuestion from './components/RotatingQuestion'
import StampDemo from './components/StampDemo'
import TimeCalculator from './components/TimeCalculator'

// La página cuenta lo que gana el negocio, no la lista de funciones: cada sección es un
// resultado y el producto real es la prueba.
const navLinks = [
    { href: '#tu-tiempo', label: 'Tu tiempo' },
    { href: '#como-funciona', label: 'Pedidos completos' },
    { href: '#lealtad', label: 'Clientes que regresan' },
    { href: '#menu-con-foto', label: 'Empieza hoy' },
    { href: '#preguntas', label: 'Preguntas' },
]

const included = [
    'Pedidos que llegan escritos a tu WhatsApp',
    'Clientes que vuelven por su sello',
    'Envíos cobrados por distancia, con tus repartidores',
    'Tu menú en línea a partir de una foto',
    'Mesas que piden sin esperar al mesero',
]

const scanSavings = [
    {
        title: 'Capturar producto por producto',
        body: 'Nombres, precios y descripciones salen de la foto. Ya no los escribes uno a uno.',
    },
    {
        title: 'Armar las categorías',
        body: 'Se agrupan como vienen en tu menú impreso: tacos, bebidas, postres.',
    },
    {
        title: 'Duplicados y errores de dedo',
        body: 'Si una categoría o un producto ya existe, no se repite. Si un precio no se lee, te lo marcamos.',
    },
]

const focusRing =
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2451c5]'

function Logo({ eager = false }: { eager?: boolean }) {
    return (
        <a
            href="#main-content"
            className={`inline-flex items-center gap-2.5 font-display text-xl font-bold tracking-[-0.04em] ${focusRing}`}
        >
            <Image
                src={LogoPedilo}
                alt=""
                width={36}
                height={36}
                loading={eager ? 'eager' : 'lazy'}
                className="size-9"
            />
            <span>pedilo</span>
        </a>
    )
}

const sectionTitle =
    'font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] text-balance sm:text-6xl'

/**
 * Título de un resultado: arriba, tachado, lo que el negocio deja de hacer; abajo, lo que
 * gana. Repite el gesto de la portada, donde se tachan las preguntas del chat.
 */
function OutcomeTitle({ id, before, after }: { id: string; before: string; after: string }) {
    return (
        <h2 id={id} className={sectionTitle}>
            <span className="block text-[0.48em] leading-[1.25] tracking-[-0.03em] text-[#6f7c91] line-through decoration-[0.06em]">
                <span className="sr-only">Antes: </span>
                {before}
            </span>
            <span className="mt-3 block">
                <span className="sr-only">Ahora: </span>
                {after}
            </span>
        </h2>
    )
}

function PrimaryAction({ className = '' }: { className?: string }) {
    return (
        <Link
            href="/auth/register"
            className={`inline-flex min-h-13 items-center justify-center gap-2 rounded-xl bg-[#2451c5] px-6 text-base font-bold text-white transition-colors hover:bg-[#1e40af] ${focusRing} ${className}`}
        >
            Crear mi menú gratis
        </Link>
    )
}

export default function Page() {
    return (
        <main id="main-content" className="home-page overflow-x-clip bg-white text-[#12234a]">
            <header className="border-b border-[#dce5f3] bg-white">
                <nav
                    aria-label="Principal"
                    className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3 lg:px-8"
                >
                    <Logo eager />
                    <div className="order-3 -mx-5 flex w-[calc(100%+2.5rem)] gap-6 overflow-x-auto px-5 pb-1 text-sm font-semibold text-[#65738a] lg:order-2 lg:mx-0 lg:w-auto lg:gap-8 lg:overflow-visible lg:px-0 lg:pb-0">
                        {navLinks.map((link) => (
                            <a
                                key={link.href}
                                href={link.href}
                                className={`whitespace-nowrap py-2 hover:text-[#12234a] ${focusRing}`}
                            >
                                {link.label}
                            </a>
                        ))}
                    </div>
                    <div className="order-2 flex items-center gap-4 lg:order-3">
                        <Link
                            href="/auth/login"
                            className={`hidden min-h-11 items-center whitespace-nowrap text-sm font-semibold text-[#65738a] hover:text-[#12234a] sm:inline-flex ${focusRing}`}
                        >
                            Iniciar sesión
                        </Link>
                        <Link
                            href="/auth/register"
                            className={`inline-flex min-h-11 items-center whitespace-nowrap rounded-xl bg-[#2451c5] px-4 text-sm font-bold text-white hover:bg-[#1e40af] ${focusRing}`}
                        >
                            Crear mi menú
                        </Link>
                    </div>
                </nav>
            </header>

            {/* Portada: el chat que se ordena solo */}
            <section
                aria-labelledby="hero-title"
                className="border-b border-[#dce5f3] bg-[#f5f8fc]"
            >
                <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-14 pt-10 sm:pt-14 lg:min-h-[calc(100svh-69px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,480px)] lg:gap-16 lg:px-8 lg:py-14 xl:gap-24">
                    <div>
                        <h1
                            id="hero-title"
                            className="font-display text-[clamp(2.6rem,6.4vw,5.4rem)] font-semibold leading-[0.98] tracking-[-0.04em] text-balance"
                        >
                            Menos
                            <RotatingQuestion />
                            Más pedidos listos.
                        </h1>
                        <p className="mt-7 max-w-[34rem] text-lg leading-8 text-[#4a5878] sm:text-xl sm:leading-8">
                            Tus clientes arman su pedido en tu menú y a ti te llega completo en
                            WhatsApp. Menos horas en el chat, menos pedidos equivocados y más
                            clientes que regresan.
                        </p>
                        <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center">
                            <PrimaryAction />
                            <a
                                href="#tu-tiempo"
                                className={`inline-flex min-h-13 items-center justify-center gap-2 px-1 text-base font-bold text-[#12234a] hover:text-[#2451c5] ${focusRing}`}
                            >
                                Calcula tu tiempo
                            </a>
                        </div>
                        <ul className="mt-10 flex flex-col gap-3 border-t border-[#dce5f3] pt-6 text-[15px] font-semibold text-[#34425f] sm:flex-row sm:flex-wrap sm:gap-x-7">
                            {['Gratis', 'Tu cliente no descarga nada', 'Tu repartidor tampoco'].map(
                                (fact) => (
                                    <li key={fact} className="flex items-center gap-2">
                                        <Check
                                            className="size-4 text-[#2451c5]"
                                            aria-hidden="true"
                                        />{' '}
                                        {fact}
                                    </li>
                                ),
                            )}
                        </ul>
                    </div>
                    <HeroThread />
                    <noscript>
                        <style>
                            {'.home-thread[data-wait] * { animation-play-state: running; }'}
                        </style>
                    </noscript>
                </div>
            </section>

            {/* Resultado 1: el tiempo que hoy se va en el chat, con los números del dueño */}
            <section id="tu-tiempo" aria-labelledby="time-title" className="scroll-mt-4">
                <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
                    <div className="mb-12 grid gap-6 lg:mb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-16">
                        <h2 id="time-title" className={sectionTitle}>
                            ¿Cuántas horas se te van en el chat?
                        </h2>
                        <p className="text-lg leading-8 text-[#4a5878]">
                            Pon los números de tu negocio. Es el tiempo que hoy pasas escribiendo
                            pedidos que tu cliente podría mandarte ya armados.
                        </p>
                    </div>
                    <TimeCalculator />
                </div>
            </section>

            {/* Resultado 2: cada pedido llega completo, hasta la puerta */}
            <section
                id="como-funciona"
                aria-labelledby="rail-title"
                className="scroll-mt-4 border-t border-[#dce5f3]"
            >
                <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
                    <div
                        id="delivery"
                        className="mb-12 grid scroll-mt-8 gap-6 lg:mb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-16"
                    >
                        <OutcomeTitle
                            id="rail-title"
                            before="“¿Me repites tu dirección?”"
                            after="Cada pedido llega completo, hasta con el envío."
                        />
                        <p className="text-lg leading-8 text-[#4a5878]">
                            Tu cliente elige, ve cuánto cuesta el envío y te lo manda escrito. Tú
                            lo preparas y tu repartidor lo lleva desde un enlace. Así viaja el
                            pedido de Ana.
                        </p>
                    </div>
                    <OrderRail />
                </div>
            </section>

            {/* Resultado 3: clientes que regresan (demo con la tarjeta real) */}
            <section
                id="lealtad"
                aria-labelledby="demo-title"
                className="scroll-mt-4 border-y border-[#dce5f3] bg-[#f5f8fc]"
            >
                <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
                    <div className="mb-12 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-16">
                        <OutcomeTitle
                            id="demo-title"
                            before="Esperar a que se acuerden de ti."
                            after="Tus clientes regresan por su sello."
                        />
                        <p className="text-lg leading-8 text-[#4a5878]">
                            Cada pedido le suma un sello y su tarjeta le llega por WhatsApp. Cuando
                            la llena, vuelve contigo a cobrar su premio. Pruébalo: arma un pedido
                            en este menú de prueba y mira cómo lo gana.
                        </p>
                    </div>
                    <StampDemo />
                </div>
            </section>

            {/* Resultado 4: empezar hoy, con el escáner de menú reproduciéndose solo */}
            <section id="menu-con-foto" aria-labelledby="scan-title" className="scroll-mt-4">
                <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16 lg:px-8 lg:py-28 xl:gap-24">
                    <div className="lg:pt-2">
                        <OutcomeTitle
                            id="scan-title"
                            before="Capturar el menú producto por producto."
                            after="Recibe tu primer pedido hoy."
                        />
                        <p className="mt-6 max-w-[34rem] text-lg leading-8 text-[#4a5878]">
                            Tómale foto a tu menú impreso. Pedilo crea tus productos con sus precios
                            y categorías; los revisas, los guardas y compartes tu enlace.
                        </p>
                        <h3 className="mt-10 text-sm font-bold uppercase tracking-[0.14em] text-[#65738a]">
                            Lo que ya no haces a mano
                        </h3>
                        <ul className="mt-4 divide-y divide-[#dce5f3] border-y border-[#dce5f3]">
                            {scanSavings.map((saving) => (
                                <li key={saving.title} className="flex gap-3 py-4">
                                    <Check
                                        className="mt-1 size-5 shrink-0 text-[#2451c5]"
                                        aria-hidden="true"
                                    />
                                    <div>
                                        <p className="font-bold">{saving.title}</p>
                                        <p className="mt-1 leading-7 text-[#4a5878]">
                                            {saving.body}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>
                        <p className="mt-6 leading-7 text-[#4a5878]">
                            Nada se publica sin tu revisión: puedes corregir cualquier nombre o
                            precio, o quitar lo que no quieras agregar.
                        </p>
                    </div>
                    <MenuScanShowcase />
                </div>
            </section>

            {/* Y dentro del local: lo que deja de perderse entre la cocina y las mesas */}
            <section aria-labelledby="local-title" className="border-t border-[#dce5f3]">
                <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-24">
                    <h2
                        id="local-title"
                        className="max-w-2xl font-display text-3xl font-semibold leading-[1.05] tracking-[-0.04em] text-balance sm:text-5xl"
                    >
                        Y dentro de tu local, menos carreras.
                    </h2>
                    <div className="mt-12 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-8">
                        <div className="rounded-3xl bg-[#f5f8fc] p-4 sm:p-8">
                            <div className="px-2 pt-2 sm:px-0 sm:pt-0">
                                <h3 className="font-display text-2xl font-semibold tracking-[-0.035em]">
                                    Ningún pedido se queda olvidado
                                </h3>
                                <p className="mt-3 max-w-md leading-7 text-[#4a5878]">
                                    Tu cocina ve cada pedido en tres columnas: entra, se prepara y
                                    sale listo. Con Enter pasas el siguiente, sin buscarlo.
                                </p>
                            </div>
                            <div className="mt-6 sm:mt-8">
                                <KitchenDemo />
                            </div>
                        </div>

                        <div className="grid content-start divide-y divide-[#dce5f3]">
                            <div className="pb-8">
                                <h3 className="flex items-center gap-2 font-display text-xl font-semibold tracking-[-0.03em]">
                                    <QrCode className="size-5 text-[#2451c5]" aria-hidden="true" />
                                    Tus mesas piden sin esperar al mesero
                                </h3>
                                <p className="mt-3 leading-7 text-[#4a5878]">
                                    Cada mesa tiene su QR. El cliente pide desde su celular y tú
                                    apruebas el pedido antes de que pase a cocina.
                                </p>
                                <div className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-[#dce5f3] bg-white p-4">
                                    <div className="min-w-0 flex-1">
                                        <p className="font-bold">Mesa 4</p>
                                        <p className="text-sm text-[#65738a]">
                                            3 productos · <span className="tabular-nums">$382</span>
                                        </p>
                                    </div>
                                    <span className="rounded-lg border border-[#dce5f3] px-3 py-2 text-sm font-bold text-[#65738a]">
                                        Cancelar
                                    </span>
                                    <span className="rounded-lg bg-[#2451c5] px-3 py-2 text-sm font-bold text-white">
                                        Aprobar
                                    </span>
                                </div>
                            </div>
                            <div className="pt-8">
                                <h3 className="font-display text-xl font-semibold tracking-[-0.03em]">
                                    Cierras a tu hora, sin pedidos tarde
                                </h3>
                                <p className="mt-3 leading-7 text-[#4a5878]">
                                    Abre por turnos, cierra a mano cuando se acabe todo y pon una
                                    hora para el último pedido.
                                </p>
                                <dl className="mt-5 grid grid-cols-3 border-y border-[#dce5f3] text-sm">
                                    {[
                                        ['Comida', '13:00–17:00'],
                                        ['Cena', '19:00–23:00'],
                                        ['Último pedido', '22:30'],
                                    ].map(([label, value]) => (
                                        <div key={label} className="py-3 pr-2">
                                            <dt className="text-[#65738a]">{label}</dt>
                                            <dd className="mt-0.5 font-mono font-medium">
                                                {value}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Preguntas */}
            <section
                id="preguntas"
                aria-labelledby="faq-title"
                className="scroll-mt-4 border-t border-[#dce5f3]"
            >
                <div className="mx-auto grid max-w-7xl gap-10 px-5 py-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-20 lg:px-8 lg:py-28">
                    <h2
                        id="faq-title"
                        className="font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] sm:text-5xl"
                    >
                        Lo que nos preguntan antes de empezar.
                    </h2>
                    <FaqList />
                </div>
            </section>

            {/* Cierre: precio y acción */}
            <section id="precio" aria-labelledby="price-title" className="bg-[#2451c5] text-white">
                <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-end lg:gap-20 lg:px-8 lg:py-28">
                    <div>
                        <h2
                            id="price-title"
                            className="font-display text-[clamp(4rem,13vw,10rem)] font-semibold leading-[0.85] tracking-[-0.04em]"
                        >
                            Gratis.
                        </h2>
                        <p className="mt-8 max-w-xl text-xl leading-8 text-[#dbe5ff]">
                            Todo lo que ganas en esta página, sin pagar nada.
                        </p>
                        <Link
                            href="/auth/register"
                            className="mt-9 inline-flex min-h-13 items-center gap-2 rounded-xl bg-white px-6 text-base font-bold text-[#12234a] transition-colors hover:bg-[#eaf0ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                        >
                            Crear mi menú gratis
                        </Link>
                    </div>
                    <ul className="divide-y divide-white/20! border-y border-white/20!">
                        {included.map((item) => (
                            <li
                                key={item}
                                className="flex items-center gap-3 py-3.5 text-base font-semibold"
                            >
                                <Check
                                    className="size-4 shrink-0 text-[#b9cbff]"
                                    aria-hidden="true"
                                />
                                {item}
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            <footer className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-12 lg:px-8">
                <div className="flex flex-col justify-between gap-8 sm:flex-row sm:items-start">
                    <div>
                        <Logo />
                        <p className="mt-4 max-w-xs text-sm leading-6 text-[#65738a]">
                            Pedidos claros en WhatsApp para restaurantes y negocios de comida.
                        </p>
                        <div className="mt-4 flex flex-col gap-1 text-sm text-[#65738a]">
                            <a
                                href="mailto:soporte@pedilo.mx"
                                className="w-fit hover:text-[#12234a]"
                            >
                                soporte@pedilo.mx
                            </a>
                            <a
                                href="mailto:privacidad@pedilo.mx"
                                className="w-fit hover:text-[#12234a]"
                            >
                                privacidad@pedilo.mx
                            </a>
                        </div>
                    </div>
                    <nav
                        aria-label="Información legal y navegación"
                        className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm font-semibold text-[#65738a] sm:flex sm:max-w-xl sm:flex-wrap sm:justify-end"
                    >
                        {[
                            ['#tu-tiempo', 'Tu tiempo'],
                            ['#como-funciona', 'Pedidos completos'],
                            ['#lealtad', 'Clientes que regresan'],
                            ['#preguntas', 'Preguntas'],
                            ['/auth/login', 'Iniciar sesión'],
                            ['/privacidad', 'Privacidad'],
                            ['/terminos', 'Términos de clientes'],
                            ['/terminos-restaurantes', 'Términos de restaurantes'],
                            ['/arco', 'Derechos ARCO'],
                            ['/productos-y-contenido', 'Productos y contenido'],
                            ['/propiedad-intelectual', 'Propiedad intelectual'],
                            ['/marketing', 'Marketing'],
                        ].map(([href, label]) => (
                            <Link key={href} href={href} className="hover:text-[#12234a]">
                                {label}
                            </Link>
                        ))}
                    </nav>
                </div>
                <div className="border-t border-[#dce5f3] pt-6 text-xs text-[#65738a]">
                    © 2026 Pedilo
                </div>
            </footer>
        </main>
    )
}
