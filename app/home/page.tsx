import { Check, QrCode } from 'lucide-react'
import Image from 'next/image'
import Link from 'next/link'
import LogoPedilo from '../../public/logoPediloSinfondo.png'
import FaqList from './components/FaqList'
import HeroThread from './components/HeroThread'
import KitchenDemo from './components/KitchenDemo'
import OrderRail from './components/OrderRail'
import RotatingQuestion from './components/RotatingQuestion'
import StampDemo from './components/StampDemo'

const navLinks = [
    { href: '#como-funciona', label: 'Cómo funciona' },
    { href: '#delivery', label: 'Delivery' },
    { href: '#lealtad', label: 'Tarjeta de lealtad' },
    { href: '#preguntas', label: 'Preguntas' },
]

const included = [
    'Menú en línea con fotos y opciones',
    'Pedidos completos en tu WhatsApp',
    'Envíos por distancia con tus repartidores',
    'Tarjeta de lealtad con tu diseño',
    'Pedidos desde la mesa con QR',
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
                            Comparte tu menú, recibe cada pedido completo en WhatsApp, mándalo con
                            tu repartidor y premia a los clientes que vuelven.
                        </p>
                        <div className="mt-9 flex flex-col gap-4 sm:flex-row sm:items-center">
                            <PrimaryAction />
                            <a
                                href="#como-funciona"
                                className={`inline-flex min-h-13 items-center justify-center gap-2 px-1 text-base font-bold text-[#12234a] hover:text-[#2451c5] ${focusRing}`}
                            >
                                Ver cómo funciona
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

            {/* El recorrido completo del pedido, con delivery */}
            <section id="como-funciona" aria-labelledby="rail-title" className="scroll-mt-4">
                <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
                    <div
                        id="delivery"
                        className="mb-12 grid scroll-mt-8 gap-6 lg:mb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-16"
                    >
                        <h2
                            id="rail-title"
                            className="font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] text-balance sm:text-6xl"
                        >
                            Del menú a la puerta.
                            <br />Y de vuelta por más.
                        </h2>
                        <p className="text-lg leading-8 text-[#4a5878]">
                            Así viaja el pedido de Ana. Tú decides hasta dónde entregas y cuánto
                            cobras; tu repartidor lo lleva desde un enlace.
                        </p>
                    </div>
                    <OrderRail />
                </div>
            </section>

            {/* Demo: pide y gana el sello */}
            <section
                id="lealtad"
                aria-labelledby="demo-title"
                className="scroll-mt-4 border-y border-[#dce5f3] bg-[#f5f8fc]"
            >
                <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-28">
                    <div className="mb-12 grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-end lg:gap-16">
                        <h2
                            id="demo-title"
                            className="font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] text-balance sm:text-6xl"
                        >
                            Pide como tu cliente.
                            <br />
                            Mira cómo gana su sello.
                        </h2>
                        <p className="text-lg leading-8 text-[#4a5878]">
                            Es un menú de prueba con la tarjeta de lealtad real de Pedilo. Arma un
                            pedido, elige cómo lo recibes y envíalo.
                        </p>
                    </div>
                    <StampDemo />
                </div>
            </section>

            {/* También en el local: comanda, mesas con QR y horarios */}
            <section aria-labelledby="local-title">
                <div className="mx-auto max-w-7xl px-5 py-20 lg:px-8 lg:py-24">
                    <h2
                        id="local-title"
                        className="max-w-2xl font-display text-3xl font-semibold leading-[1.05] tracking-[-0.04em] text-balance sm:text-5xl"
                    >
                        Y para lo que pasa dentro de tu local.
                    </h2>
                    <div className="mt-12 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-8">
                        <div className="rounded-3xl bg-[#f5f8fc] p-4 sm:p-8">
                            <div className="px-2 pt-2 sm:px-0 sm:pt-0">
                                <h3 className="font-display text-2xl font-semibold tracking-[-0.035em]">
                                    Tu cocina en tres columnas
                                </h3>
                                <p className="mt-3 max-w-md leading-7 text-[#4a5878]">
                                    Cada pedido entra, se prepara y sale listo. Con Enter pasas el
                                    siguiente al paso que sigue, sin buscarlo en la pantalla.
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
                                    Pedidos desde la mesa
                                </h3>
                                <p className="mt-3 leading-7 text-[#4a5878]">
                                    Cada mesa tiene su QR. Tus clientes piden y llaman al mesero; tú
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
                                    Tus horarios, tus reglas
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
                            Todo lo que viste en esta página, sin pagar nada.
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
                            ['#como-funciona', 'Cómo funciona'],
                            ['#lealtad', 'Tarjeta de lealtad'],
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
