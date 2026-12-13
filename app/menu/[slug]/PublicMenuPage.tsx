'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { removedIngredientsLabel } from './features/public-menu/removedIngredients'
import { publicRecipe, removedIngredientIds } from './features/public-menu/publicRecipe'
import { flyToCart } from '@/app/components/ui/cart/flyToCart'
import dynamic from 'next/dynamic'
import posthog from 'posthog-js'
import { AlertCircle, ChevronDown, ChevronUp, Utensils } from 'lucide-react'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { getUserFriendlyError } from '@/src/lib/errors/user-friendly-error'
import { CategoryTabs } from './features/public-menu/CategoryTabs'
import { MenuHeader } from './features/public-menu/MenuHeader'
import { OrderDrawer } from './features/public-menu/OrderDrawer'
import { ProductCard } from './features/public-menu/ProductCard'
import { OrderConfirmationModal } from './features/public-menu/OrderConfirmationModal'
import { OrderTrackingBar } from './features/public-menu/OrderTrackingBar'
import { readOrderDrawerOrigin, type OrderMorphOrigin } from './features/public-menu/orderMorph'
import {
    forgetTracking,
    loadSavedTracking,
    saveTracking,
    type SavedOrderTracking,
} from './features/public-menu/orderTracking'
import { ProductCustomizeDialogSkeleton } from './features/public-menu/ProductCustomizeDialogSkeleton'
import { CatalogEmptyState } from './features/public-menu/CatalogEmptyState'
import { LoadingMenu } from './features/public-menu/LoadingMenu'
import { useBusinessMenu, type PublicMenuInitialData } from './features/public-menu/useBusinessMenu'
import { useOrderCart } from './features/public-menu/useOrderCart'
import { useOrderingStatus } from './features/public-menu/useOrderingStatus'
import {
    ClosedMenuBanner,
    ClosedRestaurantScreen,
    closedCopy,
} from './features/public-menu/ClosedRestaurantScreen'
import { createPublicOrder } from '@/src/lib/api/orderApi'
import { isTransientError, newIdempotencyKey, retryTransient } from '@/src/lib/retry/retryPolicy'
import { saveCheckoutCustomer } from './features/public-menu/savedCheckoutCustomer'
import { useMenuLoyalty } from './features/public-menu/loyalty/useMenuLoyalty'
import { CheckoutLoyaltyPanel } from './features/public-menu/loyalty/CheckoutLoyaltyPanel'
import {
    createWhatsAppOrderMessage,
    deliveryTransferNote,
    formatMoney,
    normalizeBusinessWhatsAppNumber,
} from './features/public-menu/whatsapp'
import type {
    DeliveryCheckout,
    DeliveryFeeChange,
} from './features/public-menu/delivery/deliveryQuote'
import type { PublicProduct } from './features/public-menu/publicCatalog.types'
import type { CartLine } from './features/public-menu/types'
import type { OrderFulfillmentType, OrderPaymentMethod, TransferCardSnapshot } from '@/src/lib/api/order-types'

// Tarjeta de lealtad: la banda y el bloque de "Pedido realizado" se cargan aparte (solo si
// el restaurante tiene programa) para no engordar la carga del menú.
const LazyLoyaltyMenuBand = dynamic(
    () => import('./features/public-menu/loyalty/LoyaltyMenuBand').then((mod) => mod.LoyaltyMenuBand),
    { ssr: false },
)
const LazyOrderConfirmationLoyalty = dynamic(
    () =>
        import('./features/public-menu/loyalty/OrderConfirmationLoyalty').then(
            (mod) => mod.OrderConfirmationLoyalty,
        ),
    { ssr: false },
)

const LazyProductCustomizeDialog = dynamic(
    () => import('./features/public-menu/ProductCustomizeDialog').then((module) => module.ProductCustomizeDialog),
    { loading: () => <ProductCustomizeDialogSkeleton /> },
)

function isMissingBusiness(error: unknown) {
    return (
        error instanceof ApiError &&
        (error.status === 404 ||
            error.code === 'BUSINESS_NOT_FOUND' ||
            error.code === 'PUBLIC_BUSINESS_NOT_FOUND')
    )
}

function escapeHtml(value: string) {
    return value.replace(
        /[&<>'"]/g,
        (character) =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                "'": '&#39;',
                '"': '&quot;',
            })[character] ?? character,
    )
}

function getWhatsAppRedirectMarkup(whatsappUrl?: string) {
    const manualUrl = whatsappUrl ? escapeHtml(whatsappUrl) : '#'
    const manualLinkState = whatsappUrl ? '' : ' hidden aria-disabled="true"'

    return `<style>
            :root { color-scheme: light; }
            * { box-sizing: border-box; }
            html, body { min-height: 100%; }
            body {
                margin: 0;
                background: #F5F8FC;
                color: #12234A;
                font-family: "Inter Tight", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
            }
            .redirect-shell {
                position: relative;
                isolation: isolate;
                display: grid;
                min-height: 100svh;
                place-items: center;
                overflow: hidden;
                padding: 24px;
            }
            .redirect-shell::before,
            .redirect-shell::after {
                position: absolute;
                z-index: -1;
                width: 280px;
                height: 280px;
                border: 1px solid #DCE5F3;
                border-radius: 50%;
                content: '';
            }
            .redirect-shell::before {
                top: -150px;
                right: -85px;
                background: #EAF0FF;
            }
            .redirect-shell::after {
                bottom: -180px;
                left: -105px;
                background: #FFFFFF;
            }
            .redirect-wrap { width: min(100%, 560px); }
            .brand {
                display: inline-flex;
                align-items: center;
                gap: 10px;
                margin-bottom: 22px;
                color: #12234A;
                font-size: 19px;
                font-weight: 800;
                letter-spacing: -.05em;
            }
            .brand-mark {
                display: grid;
                width: 34px;
                height: 34px;
                place-items: center;
                border-radius: 11px;
                background: #1E40AF;
                color: #FFFFFF;
                box-shadow: 0 8px 18px rgb(30 64 175 / .18);
            }
            .redirect-card {
                padding: 40px 32px 34px;
                border: 1px solid #DCE5F3;
                border-radius: 24px;
                background: #FFFFFF;
                box-shadow: 0 24px 62px rgb(18 35 74 / .11);
                text-align: center;
            }
            .route-scene {
                position: relative;
                height: 180px;
                margin-bottom: 26px;
            }
            .route-line {
                position: absolute;
                top: 90px;
                right: 19%;
                left: 19%;
                height: 2px;
                overflow: hidden;
                background: repeating-linear-gradient(90deg, #AFC2E6 0 10px, transparent 10px 18px);
            }
            .route-line::after {
                position: absolute;
                top: -3px;
                left: -16%;
                width: 14px;
                height: 8px;
                border-radius: 50%;
                background: #2451C5;
                box-shadow: 0 0 0 5px rgb(36 81 197 / .12);
                content: '';
                animation: route-dot 1.9s ease-in-out infinite;
            }
            .package {
                position: absolute;
                top: 48px;
                left: 14%;
                display: grid;
                width: 76px;
                height: 76px;
                place-items: center;
                border: 2px solid #2451C5;
                border-radius: 21px;
                background: #EAF0FF;
                color: #2451C5;
                box-shadow: 0 14px 26px rgb(30 64 175 / .14);
                animation: package-bob 3.1s ease-in-out infinite;
            }
            .whatsapp {
                position: absolute;
                top: 51px;
                right: 14%;
                display: grid;
                width: 70px;
                height: 70px;
                place-items: center;
                border: 6px solid #FFFFFF;
                border-radius: 50%;
                background: #25D366;
                color: #FFFFFF;
                box-shadow: 0 12px 24px rgb(37 211 102 / .22);
                animation: whatsapp-breathe 2.3s ease-in-out infinite;
            }
            .whatsapp::after {
                position: absolute;
                inset: -9px;
                border: 1px solid rgb(37 211 102 / .3);
                border-radius: inherit;
                content: '';
                animation: whatsapp-ring 2.3s ease-out infinite;
            }
            .status {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                margin: 0 0 12px;
                color: #16803D;
                font-size: 13px;
                font-weight: 800;
                letter-spacing: .08em;
                text-transform: uppercase;
            }
            .status-dot {
                width: 8px;
                height: 8px;
                border-radius: 50%;
                background: #25D366;
                box-shadow: 0 0 0 4px rgb(37 211 102 / .12);
            }
            h1 {
                margin: 0;
                color: #10224A;
                font-size: clamp(28px, 7vw, 38px);
                letter-spacing: -.055em;
                line-height: 1.05;
            }
            .copy {
                max-width: 34ch;
                margin: 13px auto 0;
                color: #65738A;
                font-size: 17px;
                line-height: 1.6;
            }
            .progress {
                position: relative;
                height: 5px;
                margin: 30px auto 0;
                overflow: hidden;
                border-radius: 999px;
                background: #E8EEF6;
            }
            .progress::after {
                position: absolute;
                top: 0;
                bottom: 0;
                left: -35%;
                width: 35%;
                border-radius: inherit;
                background: #2451C5;
                content: '';
                animation: progress 1.8s ease-in-out infinite;
            }
            .manual-link {
                display: inline-flex;
                min-height: 44px;
                align-items: center;
                justify-content: center;
                width: 100%;
                margin-top: 22px;
                padding: 0 18px;
                border: 1px solid #C9D6ED;
                border-radius: 12px;
                color: #1E40AF;
                font-size: 16px;
                font-weight: 800;
                text-decoration: none;
            }
            .manual-link:hover { border-color: #AFC2E6; background: #F8FAFE; }
            .manual-link[hidden] { display: none; }
            .footnote { margin: 18px 0 0; color: #8996A9; font-size: 13px; line-height: 1.5; }
            @keyframes route-dot {
                0% { transform: translateX(0); opacity: 0; }
                15%, 75% { opacity: 1; }
                100% { transform: translateX(700%); opacity: 0; }
            }
            @keyframes package-bob {
                0%, 100% { transform: translateY(2px) rotate(-2deg); }
                50% { transform: translateY(-7px) rotate(2deg); }
            }
            @keyframes whatsapp-breathe {
                0%, 100% { transform: scale(1); }
                50% { transform: scale(1.06); }
            }
            @keyframes whatsapp-ring {
                0%, 65%, 100% { opacity: 0; transform: scale(.8); }
                30% { opacity: 1; transform: scale(1); }
            }
            @keyframes progress {
                0% { transform: translateX(0); }
                100% { transform: translateX(390%); }
            }
            @media (max-width: 420px) {
                .redirect-shell {
                    min-height: 100svh;
                    padding: max(14px, env(safe-area-inset-top)) 12px max(14px, env(safe-area-inset-bottom));
                }
                .redirect-wrap { width: 100%; }
                .brand { margin-bottom: 18px; }
                .redirect-card {
                    padding: 34px 20px 30px;
                    border-radius: 22px;
                }
                .route-scene { height: 190px; margin-bottom: 24px; }
                .package {
                    top: 54px;
                    left: 6%;
                    width: 82px;
                    height: 82px;
                }
                .package svg { width: 48px; height: 48px; }
                .whatsapp {
                    top: 57px;
                    right: 6%;
                    width: 78px;
                    height: 78px;
                }
                .whatsapp svg { width: 38px; height: 38px; }
                .route-line { top: 96px; right: 20%; left: 20%; }
                h1 { font-size: clamp(30px, 8.8vw, 36px); }
                .copy { font-size: 16px; line-height: 1.55; }
                .progress { height: 6px; margin-top: 28px; }
                .manual-link { width: 100%; min-height: 50px; margin-top: 20px; }
                .footnote { margin-top: 14px; line-height: 1.5; }
            }
            @media (prefers-reduced-motion: reduce) {
                .route-line::after, .package, .whatsapp, .whatsapp::after, .progress::after { animation: none; }
            }
        </style>
        <main class="redirect-shell" aria-live="polite">
            <div class="redirect-wrap">
                <div class="brand" aria-label="Pedilo">
                    <span class="brand-mark" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="17" height="17" fill="none">
                            <path d="M6 4.5h12l-1.2 4.2H7.2L6 4.5Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
                            <path d="M7.4 8.7v8.8c0 1.1.9 2 2 2h5.2c1.1 0 2-.9 2-2V8.7M9.5 12.2h5M9.5 15.2h3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
                        </svg>
                    </span>
                    pedilo
                </div>
                <section class="redirect-card" role="status" aria-label="Preparando la redirección a WhatsApp">
                    <div class="route-scene" aria-hidden="true">
                        <div class="route-line"></div>
                        <div class="package">
                            <svg viewBox="0 0 48 48" width="42" height="42" fill="none">
                                <path d="m9 16 15-7 15 7-15 7-15-7Z" fill="#DCE8FF" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" />
                                <path d="M9 16v16l15 8 15-8V16M24 23v17M16.5 12.5l15 7" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" />
                            </svg>
                        </div>
                        <div class="whatsapp">
                            <svg viewBox="0 0 24 24" width="34" height="34" fill="none">
                                <path d="M20 11.6a8 8 0 0 1-11.8 7l-3.2 1 1-3.1A8 8 0 1 1 20 11.6Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" />
                                <path d="M9.2 8.6c.2-.4.4-.4.7-.4h.4c.2 0 .3.1.4.4l.6 1.4c.1.3.1.5-.1.7l-.5.6c.5 1 1.2 1.7 2.2 2.2l.6-.5c.2-.2.4-.2.7-.1l1.4.6c.3.1.4.2.4.4v.4c0 .3 0 .5-.4.7-.4.2-1.3.4-2.1.1-1.2-.4-2.4-1.1-3.3-2-.9-.9-1.6-2.1-2-3.3-.3-.8-.1-1.7.1-2.1Z" fill="currentColor" />
                            </svg>
                        </div>
                    </div>
                    <p class="status"><span class="status-dot"></span>Pedido listo</p>
                    <h1>¡Tu pedido va en camino!</h1>
                    <p class="copy">Abriendo WhatsApp para que continúes con el negocio.</p>
                    <div class="progress" aria-hidden="true"></div>
                    <a id="manual-whatsapp-link" class="manual-link" href="${manualUrl}" target="_self"${manualLinkState}>Abrir WhatsApp manualmente</a>
                    <p class="footnote">Si no se abre automáticamente, usa el botón para continuar.</p>
                </section>
            </div>
        </main>`
}

export default function PublicMenuPage({
    slug,
    initialData,
}: {
    slug: string
    initialData?: PublicMenuInitialData
}) {
    const query = useBusinessMenu(slug, initialData)
    // Si recibe pedidos lo decide el servidor (cada minuto y al volver a la pestaña).
    const orderingStatus = useOrderingStatus(query.data?.business.id, initialData)
    const acceptingOrders = orderingStatus.acceptingOrders
    // Cerrado: primero la pantalla; con "Ver el menú" se navega sin carrito. Al volver a abrir
    // se olvida, para que un nuevo cierre muestre la pantalla otra vez.
    const [browsingClosed, setBrowsingClosed] = useState(false)
    if (acceptingOrders && browsingClosed) setBrowsingClosed(false)
    // Cada producto agregado va en su propia línea (aunque sea igual a otra): la cantidad solo se
    // cambia con el selector, en el detalle del producto o en el carrito.
    const cart = useOrderCart(undefined, { separateLines: true })
    const [menuId, setMenuId] = useState('')
    const [activeCategory, setActiveCategory] = useState('')
    const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<Set<string>>(() => new Set())
    const [product, setProduct] = useState<PublicProduct | null>(null)
    const [editingLineKey, setEditingLineKey] = useState<string | null>(null)
    const [editingSelections, setEditingSelections] = useState<CartLine['selections']>([])
    const [editingQuantity, setEditingQuantity] = useState(1)
    const [editingRemoved, setEditingRemoved] = useState<CartLine['removedIngredients']>([])
    const [orderOpen, setOrderOpen] = useState(false)
    const [isSubmittingOrder, setIsSubmittingOrder] = useState(false)
    // El envío falló por la conexión y se está repitiendo solo.
    const [orderRetrying, setOrderRetrying] = useState(false)
    // Misma llave mientras el pedido sea el mismo: repetir el envío (solo o con el botón) nunca
    // lo duplica. Cambia el carrito o los datos y es otro pedido, con otra llave.
    const orderKeyRef = useRef<{ key: string; fingerprint: string } | null>(null)
    const [orderError, setOrderError] = useState<string | null>(null)
    const [couponApplicationError, setCouponApplicationError] = useState(false)
    const [priceChange, setPriceChange] = useState<{
        expectedSubtotal: number
        currentSubtotal: number
        difference: number
    } | null>(null)
    const [deliveryFeeChange, setDeliveryFeeChange] = useState<DeliveryFeeChange | null>(null)
    const [confirmedDeliveryFee, setConfirmedDeliveryFee] = useState<number | null>(null)
    const [orderConfirmed, setOrderConfirmed] = useState(false)
    // Recién confirmado: el panel del pedido se convierte en la tarjeta de confirmación. Mientras
    // la tarjeta lo cubre, el panel sigue abierto con su contenido (y el carrito intacto).
    const [orderMorph, setOrderMorph] = useState<OrderMorphOrigin | null>(null)
    // Cambia al terminar un pedido para que el panel vuelva a abrir limpio.
    const [drawerGeneration, setDrawerGeneration] = useState(0)
    // Pedido confirmado cuyo panel aún no se cierra. Se cierra una sola vez: al quedar cubierto
    // por la confirmación o, si se cierra antes de terminar la animación, al cerrarla.
    const checkoutPendingRef = useRef(false)
    const finishCheckout = () => {
        if (!checkoutPendingRef.current) return
        checkoutPendingRef.current = false
        cart.clear()
        setOrderOpen(false)
        setDrawerGeneration((current) => current + 1)
    }
    const [manualWhatsAppUrl, setManualWhatsAppUrl] = useState<string | null>(null)
    const [transferCard, setTransferCard] = useState<TransferCardSnapshot | null>(null)
    const [confirmedOrderTotal, setConfirmedOrderTotal] = useState<number | null>(null)
    const [confirmedOrderNumber, setConfirmedOrderNumber] = useState<number | undefined>()
    const [confirmedCustomerName, setConfirmedCustomerName] = useState('cliente')
    // Seguimiento de la solicitud enviada (el restaurante debe aceptarla).
    const [trackingToken, setTrackingToken] = useState<string | null>(null)
    const [savedTracking, setSavedTracking] = useState<SavedOrderTracking | null>(null)
    useEffect(() => {
        // Solo en el navegador: al recargar el menú, el pedido enviado sigue a la vista.
        // eslint-disable-next-line react-hooks/set-state-in-effect -- lectura única del dispositivo
        setSavedTracking(loadSavedTracking(slug))
    }, [slug])
    const openSavedTracking = (saved: SavedOrderTracking) => {
        setTrackingToken(saved.token)
        setConfirmedOrderNumber(saved.orderNumber)
        setConfirmedOrderTotal(saved.total)
        setConfirmedDeliveryFee(saved.deliveryFee)
        setTransferCard(saved.paymentMethod === 'TRANSFER' ? saved.transferCard : null)
        setConfirmedCustomerName(saved.customerName)
        setManualWhatsAppUrl(null)
        setOrderMorph(null)
        setOrderConfirmed(true)
    }
    // Tarjeta de lealtad: premio en el checkout (lo valida el servidor) y llave del cliente.
    const menuLoyalty = useMenuLoyalty(slug, priceChange?.currentSubtotal ?? cart.total)
    const menus = useMemo(
        () => query.data?.menus.filter((menu) => menu.isActive) ?? [],
        [query.data],
    )
    const menu = menus.find((item) => item.id === menuId) ?? menus[0]
    const categories = useMemo(
        () =>
            menu?.categories
                .filter((category) => category.isActive)
                .sort((a, b) => a.sortOrder - b.sortOrder) ?? [],
        [menu],
    )
    const selectCategory = (categoryId: string) => {
        setActiveCategory(categoryId)
        setCollapsedCategoryIds((current) => {
            if (!current.has(categoryId)) return current
            const next = new Set(current)
            next.delete(categoryId)
            return next
        })
    }
    const toggleCategory = (categoryId: string) => {
        setCollapsedCategoryIds((current) => {
            const next = new Set(current)
            if (next.has(categoryId)) next.delete(categoryId)
            else next.add(categoryId)
            return next
        })
    }

    if (query.isLoading) return <LoadingMenu />
    if (query.isError || !query.data) {
        const missingBusiness = isMissingBusiness(query.error)
        const friendlyError = getUserFriendlyError(query.error, {
            fallback: {
                title: 'No pudimos cargar el menú',
                description: 'Inténtalo nuevamente en unos momentos.',
            },
        })

        if (missingBusiness) {
            return (
                <main className="grid min-h-screen place-items-center bg-[#F5F8FC] px-5 py-10 sm:px-6">
                    <section
                        aria-labelledby="business-not-found-title"
                        className="w-full max-w-lg rounded-[28px] border border-[#DCE5F3] bg-white p-7 text-center shadow-[0_22px_60px_rgb(16_34_74_/_0.09)] sm:p-10"
                    >
                        <div className="mx-auto flex h-40 w-full max-w-[240px] items-center justify-center text-[#2451C5]">
                            <svg
                                aria-hidden="true"
                                viewBox="0 0 240 160"
                                className="h-full w-full"
                                fill="none"
                            >
                                <path
                                    d="M42 137h156"
                                    stroke="#DCE5F3"
                                    strokeLinecap="round"
                                    strokeWidth="4"
                                />
                                <path
                                    d="M58 137V66h124v71"
                                    fill="#F5F8FC"
                                    stroke="#2451C5"
                                    strokeLinejoin="round"
                                    strokeWidth="4"
                                />
                                <path
                                    d="M50 66h140l-10-27H60L50 66Z"
                                    fill="#EAF0FF"
                                    stroke="#2451C5"
                                    strokeLinejoin="round"
                                    strokeWidth="4"
                                />
                                <path
                                    d="M50 66c0 9 8 16 18 16s18-7 18-16c0 9 8 16 18 16s18-7 18-16c0 9 8 16 18 16s18-7 18-16c0 9 8 16 18 16s18-7 18-16"
                                    fill="#DCE8FF"
                                    stroke="#2451C5"
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    strokeWidth="4"
                                />
                                <path
                                    d="M91 137V99c0-5 4-9 9-9h20c5 0 9 4 9 9v38"
                                    fill="#FFF"
                                    stroke="#2451C5"
                                    strokeLinejoin="round"
                                    strokeWidth="4"
                                />
                                <path
                                    d="M151 99h16M151 112h16"
                                    stroke="#9EB5E8"
                                    strokeLinecap="round"
                                    strokeWidth="4"
                                />
                                <path
                                    d="M174 28c4-5 10-7 16-5M184 15c2-5 7-8 12-8"
                                    stroke="#A9BDEB"
                                    strokeLinecap="round"
                                    strokeWidth="4"
                                />
                                <circle cx="184" cy="25" r="3" fill="#A9BDEB" />
                            </svg>
                        </div>
                        <h1
                            id="business-not-found-title"
                            className="mt-6 font-display text-3xl leading-tight tracking-[-0.04em] text-[#10224A] sm:text-4xl"
                        >
                            Este menú ya no está disponible
                        </h1>
                        <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-[#65738A] sm:text-base">
                            Parece que el enlace cambió o el negocio dejó de publicar su menú en
                            Pedilo. Ponte en contacto directamente con el negocio para confirmar su
                            nuevo enlace o disponibilidad.
                        </p>
                    </section>
                </main>
            )
        }

        return (
            <main className="grid min-h-screen place-items-center bg-[#F5F8FC] p-6 text-center">
                <div>
                    <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-[#EAF0FF] text-[#2451C5]">
                        <AlertCircle />
                    </div>
                    <h1 className="mt-5 font-display text-3xl text-[#10224A]">
                        {friendlyError.title}
                    </h1>
                    <p className="mt-2 max-w-sm text-sm leading-6 text-[#65738A]">
                        {friendlyError.description}
                    </p>
                    {query.error instanceof ApiError && query.error.status !== 404 && (
                        <button
                            type="button"
                            onClick={() => void query.refetch()}
                            className="mt-5 rounded-xl bg-[#1E40AF] px-4 py-3 text-sm font-bold text-white"
                        >
                            Reintentar
                        </button>
                    )}
                </div>
            </main>
        )
    }

    const catalog = query.data!
    async function sendWhatsAppOrder(
        customerName: string,
        customerPhone: string,
        notes: string,
        fulfillmentType: OrderFulfillmentType,
        ignoreCustomerDiscount = false,
        acceptPriceChange = false,
        paymentMethod: OrderPaymentMethod = 'CASH',
        delivery?: DeliveryCheckout,
    ) {
        const businessWhatsAppNumber = normalizeBusinessWhatsAppNumber(
            catalog.business.whatsappNumber,
        )

        if (!businessWhatsAppNumber) {
            setOrderError('Este negocio todavía no tiene un número de WhatsApp válido.')
            return
        }

        setIsSubmittingOrder(true)
        setOrderError(null)
        setCouponApplicationError(false)

        let whatsappWindow: Window | null = null

        try {
            const orderPayload: Parameters<typeof createPublicOrder>[1] = {
                customer: { name: customerName, phone: customerPhone },
                fulfillmentType,
                ...(paymentMethod === 'TRANSFER' ? { paymentMethod } : {}),
                items: cart.lines.map((line) => ({
                    productId: line.product.id,
                    quantity: line.quantity,
                    ...removedIngredientIds(line),
                    expectedUnitPrice: line.unitPrice,
                    optionIds: line.selections
                        .filter((selection) => selection.kind === 'product-option')
                        .flatMap((selection) =>
                            Array.from({ length: selection.quantity }, () => selection.id),
                        ),
                    ...(line.selections.some((selection) => selection.kind === 'combo-choice')
                        ? {
                              comboChoiceIds: line.selections
                                  .filter((selection) => selection.kind === 'combo-choice')
                                  .flatMap((selection) =>
                                      Array.from(
                                          { length: selection.quantity },
                                          () => selection.id,
                                      ),
                                  ),
                          }
                        : {}),
                })),
                ...(notes ? { notes } : {}),
                ...(ignoreCustomerDiscount ? { ignoreCustomerDiscount: true } : {}),
                expectedSubtotal: cart.total,
                ...(acceptPriceChange ? { acceptPriceChange: true } : {}),
                ...(menuLoyalty.payload ? { loyalty: menuLoyalty.payload } : {}),
                ...(fulfillmentType === 'DELIVERY' && delivery
                    ? {
                          delivery: {
                              // Opcionales: el pin basta para entregar.
                              ...(delivery.address ? { address: delivery.address } : {}),
                              ...(delivery.neighborhood
                                  ? { neighborhood: delivery.neighborhood }
                                  : {}),
                              ...(delivery.reference ? { reference: delivery.reference } : {}),
                              latitude: delivery.latitude,
                              longitude: delivery.longitude,
                          },
                          expectedDeliveryFee: delivery.expectedFee,
                      }
                    : {}),
            }
            const fingerprint = JSON.stringify(orderPayload)
            if (orderKeyRef.current?.fingerprint !== fingerprint)
                orderKeyRef.current = { key: newIdempotencyKey(), fingerprint }
            const orderKey = orderKeyRef.current.key
            // Sin red o con el servidor caído se repite solo (1 s, 2 s, 4 s, 8 s) con la misma
            // llave: si un intento sí llegó, el servidor devuelve ese pedido en vez de otro.
            const createdOrder = await retryTransient(
                () => createPublicOrder(catalog.business.id, orderPayload, orderKey),
                { onRetry: () => setOrderRetrying(true) },
            )
            orderKeyRef.current = null
            // El envío confirmado es el que calculó el servidor al crear el pedido.
            const confirmedFee =
                fulfillmentType === 'DELIVERY' ? (createdOrder.deliveryFee ?? delivery?.expectedFee ?? 0) : 0

            const lines = cart.lines.flatMap((line) => [
                `${line.quantity}x ${line.product.name} — $${(line.unitPrice * line.quantity).toLocaleString('es-MX')}`,
                ...(line.product.includedProducts?.length
                    ? [
                          `  Incluye: ${line.product.includedProducts.map((item) => `${item.quantity && item.quantity > 1 ? `${item.quantity}x ` : ''}${item.product.name}`).join(', ')}`,
                      ]
                    : []),
                ...(line.selections.length
                    ? [
                          `  Selección: ${line.selections.map((selection) => `${selection.name}${selection.quantity > 1 ? ` x${selection.quantity}` : ''}`).join(', ')}`,
                      ]
                    : []),
                ...(removedIngredientsLabel(line.removedIngredients)
                    ? [`  ${removedIngredientsLabel(line.removedIngredients)}`]
                    : []),
            ])
            lines.push(
                `Subtotal: $${createdOrder.subtotal.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`,
            )
            if (createdOrder.discountAmount && createdOrder.discountAmount > 0) {
                lines.push(
                    `Descuento personal: −$${createdOrder.discountAmount.toLocaleString('es-MX', { minimumFractionDigits: 2 })}`,
                )
            }
            if (createdOrder.loyaltyDiscountAmount && createdOrder.loyaltyDiscountAmount > 0) {
                lines.push(
                    `Premio de lealtad${createdOrder.loyaltyReward ? ` (${createdOrder.loyaltyReward.label})` : ''}: −$${formatMoney(createdOrder.loyaltyDiscountAmount)}`,
                )
            }
            if (createdOrder.packagingFee && createdOrder.packagingFee > 0) {
                lines.push(`Desechables: $${formatMoney(createdOrder.packagingFee)}`)
            }
            if (fulfillmentType === 'DELIVERY') {
                lines.push(`Envío a domicilio: $${formatMoney(confirmedFee)}`)
            }
            const message = createWhatsAppOrderMessage({
                businessName: catalog.business.name,
                customerName,
                customerPhone,
                fulfillmentType,
                lines,
                total: `$${(createdOrder.total + confirmedFee).toLocaleString('es-MX', { minimumFractionDigits: 2 })}`,
                notes,
                ...(fulfillmentType === 'DELIVERY' && delivery
                    ? {
                          delivery: {
                              address: delivery.address,
                              neighborhood: delivery.neighborhood,
                              reference: delivery.reference,
                              latitude: delivery.latitude,
                              longitude: delivery.longitude,
                              paymentNote:
                                  paymentMethod === 'TRANSFER'
                                      ? deliveryTransferNote(confirmedFee)
                                      : `Efectivo al repartidor ($${formatMoney(createdOrder.total + confirmedFee)})`,
                          },
                      }
                    : {}),
            })
            const whatsappUrl = `https://wa.me/${businessWhatsAppNumber}?text=${encodeURIComponent(message)}`
            setTransferCard(createdOrder.transferCard ?? null)
            setConfirmedOrderTotal(createdOrder.total)
            setConfirmedDeliveryFee(fulfillmentType === 'DELIVERY' ? confirmedFee : null)
            setDeliveryFeeChange(null)
            setConfirmedOrderNumber(createdOrder.orderNumber)
            setConfirmedCustomerName(customerName)
            setTrackingToken(createdOrder.trackingToken ?? null)
            if (createdOrder.trackingToken) {
                const saved: SavedOrderTracking = {
                    token: createdOrder.trackingToken,
                    orderNumber: createdOrder.orderNumber,
                    total: createdOrder.total,
                    deliveryFee: fulfillmentType === 'DELIVERY' ? confirmedFee : null,
                    paymentMethod,
                    transferCard: createdOrder.transferCard ?? null,
                    customerName,
                    savedAt: Date.now(),
                }
                saveTracking(slug, saved)
                setSavedTracking(saved)
            }
            // Solo un cliente NUEVO recibe la llave de su tarjeta (nunca por teléfono).
            if (createdOrder.loyaltyCardToken) menuLoyalty.rememberToken(createdOrder.loyaltyCardToken)
            if (createdOrder.loyaltyReward) menuLoyalty.reset()

            // Only attempt to open WhatsApp after the backend has confirmed the
            // order. Errors, warnings and price conflicts stay in checkout.
            try {
                whatsappWindow = window.open('about:blank', '_blank')
                if (whatsappWindow?.document?.body) {
                    whatsappWindow.document.title = 'Continuando en WhatsApp · Pedilo'
                    whatsappWindow.document.body.innerHTML = getWhatsAppRedirectMarkup(whatsappUrl)
                    whatsappWindow.location.href = whatsappUrl
                } else {
                    setManualWhatsAppUrl(whatsappUrl)
                }
            } catch {
                if (whatsappWindow) {
                    whatsappWindow.close()
                }
                setManualWhatsAppUrl(whatsappUrl)
            }

            posthog.capture('public_order_created', {
                item_count: cart.totalItems,
                order_total: createdOrder.total,
                discount_amount: createdOrder.discountAmount ?? 0,
                has_notes: Boolean(notes),
            })

            // El siguiente pedido llega con nombre y teléfono listos (solo en este navegador).
            saveCheckoutCustomer(customerName, customerPhone)
            const origin = readOrderDrawerOrigin()
            checkoutPendingRef.current = true
            // Con animación, el panel se cierra cuando la tarjeta ya lo tapó (onMorphCovered).
            if (origin) setOrderMorph(origin)
            else finishCheckout()
            setOrderConfirmed(true)
        } catch (error) {
            if (error instanceof ApiError && error.code === 'RESTAURANT_CLOSED') {
                // Cerró mientras elegía: el carrito se conserva para cuando vuelva a abrir.
                orderingStatus.markClosed(error.message)
                setOrderOpen(false)
                setOrderError(null)
                setManualWhatsAppUrl(null)
                return
            }
            const discountFailed =
                error instanceof ApiError &&
                error.code === 'CUSTOMER_DISCOUNT_APPLICATION_FAILED'
            const customerDisabled = error instanceof ApiError && error.code === 'CUSTOMER_DISABLED'
            if (error instanceof ApiError && error.code === 'DELIVERY_FEE_CHANGED') {
                // Misma regla que el cambio de precio: el pedido no se creó y el cliente
                // debe confirmar el nuevo total antes de reintentar.
                const details = error.details as Partial<DeliveryFeeChange> | undefined
                if (
                    typeof details?.expectedDeliveryFee === 'number' &&
                    typeof details.currentDeliveryFee === 'number'
                ) {
                    setDeliveryFeeChange({
                        expectedDeliveryFee: details.expectedDeliveryFee,
                        currentDeliveryFee: details.currentDeliveryFee,
                        distanceKm: Number(details.distanceKm ?? 0),
                    })
                    setOrderError(null)
                    return
                }
            }
            if (
                error instanceof ApiError &&
                (error.code === 'LOYALTY_REWARD_CHANGED' || error.code === 'LOYALTY_REWARD_UNAVAILABLE')
            ) {
                // Igual que el cambio de precio: el pedido no se creó y el cliente confirma el
                // nuevo total (el premio se recalcula o se quita si ya no aplica).
                const details = error.details as
                    | { expectedDiscount?: number; currentDiscount?: number; reason?: string }
                    | undefined
                menuLoyalty.markChanged({
                    expectedDiscount: Number(details?.expectedDiscount ?? menuLoyalty.discount),
                    currentDiscount: Number(details?.currentDiscount ?? 0),
                    reason: details?.reason ?? null,
                })
                setOrderError(null)
                return
            }
            if (error instanceof ApiError && error.code === 'DELIVERY_OUT_OF_RANGE') {
                setDeliveryFeeChange(null)
                setOrderError(
                    'Tu ubicación está fuera del área de entrega. Marca otra ubicación o elige recogerlo.',
                )
                return
            }
            if (
                error instanceof ApiError &&
                (error.code === 'DELIVERY_UNAVAILABLE' || error.code === 'DELIVERY_NOT_CONFIGURED')
            ) {
                setDeliveryFeeChange(null)
                setOrderError(
                    'Este negocio ya no está entregando a domicilio. Elige otra forma de entrega.',
                )
                return
            }
            if (error instanceof ApiError && error.code === 'ORDER_PRICE_CHANGED') {
                const details = error.details as
                    | {
                    expectedSubtotal?: number
                    currentSubtotal?: number
                    difference?: number
                } | undefined
                if (typeof details?.expectedSubtotal === 'number' && typeof details.currentSubtotal === 'number') {
                    try {
                        const refreshedDiscounts = await query.discountsQuery.refetch()
                        cart.syncDiscounts(refreshedDiscounts.data ?? [])
                    } catch {
                        // The warning remains visible and the user can retry the synchronization.
                    }
                    setPriceChange({
                        expectedSubtotal: details.expectedSubtotal,
                        currentSubtotal: details.currentSubtotal,
                        difference: details.difference ?? details.currentSubtotal - details.expectedSubtotal,
                    })
                }
                setOrderError(null)
                return
            }
            setCouponApplicationError(discountFailed)
            const friendlyOrderError = getUserFriendlyError(error, {
                fallback: {
                    title: 'No pudimos crear tu pedido',
                    description: 'No pudimos crear tu pedido. Inténtalo nuevamente.',
                },
            }).description
            const controlledOrderError = isTransientError(error)
                ? 'Lo intentamos varias veces y no logramos enviar tu pedido. Revisa tu conexión e inténtalo de nuevo: no se va a duplicar.'
                : error instanceof ApiError && error.code === 'INTERNAL_ERROR'
                  ? 'No pudimos crear tu pedido. Inténtalo nuevamente.'
                  : friendlyOrderError
            setOrderError(discountFailed || customerDisabled ? null : controlledOrderError)
            if (error instanceof ApiError && error.code === 'PAYMENT_CARD_UNAVAILABLE') {
            setOrderError(
                    'La tarjeta para transferencias no se cargó correctamente. Selecciona efectivo para continuar.',
            )
            }
            if (customerDisabled) {
                setOrderError('Este cliente está deshabilitado y no puede realizar pedidos en este negocio.')
            }
            setManualWhatsAppUrl(null)
        } finally {
            setIsSubmittingOrder(false)
            setOrderRetrying(false)
        }
    }

    const ordering = orderingStatus.ordering
    const closed = closedCopy(ordering)
    const trackingBar = !orderConfirmed && savedTracking && cart.totalItems === 0 && (
        <OrderTrackingBar
            saved={savedTracking}
            onOpen={() => openSavedTracking(savedTracking)}
            onDismiss={() => {
                forgetTracking(slug)
                setSavedTracking(null)
            }}
        />
    )

    const confirmation = orderConfirmed && (
        <OrderConfirmationModal
            morphFrom={orderMorph}
            onMorphCovered={finishCheckout}
            onClose={() => {
                // Cerrada antes de que la animación tapara el panel: se cierra ahora.
                finishCheckout()
                setOrderConfirmed(false)
                setOrderMorph(null)
                setManualWhatsAppUrl(null)
                setTransferCard(null)
                setConfirmedOrderNumber(undefined)
                setConfirmedDeliveryFee(null)
                setTrackingToken(null)
            }}
            trackingToken={trackingToken}
            whatsappUrl={manualWhatsAppUrl}
            paymentMethod={transferCard ? 'TRANSFER' : 'CASH'}
            transferCard={transferCard}
            total={confirmedOrderTotal ?? 0}
            deliveryFee={confirmedDeliveryFee}
            businessWhatsAppNumber={catalog.business.whatsappNumber}
            orderNumber={confirmedOrderNumber}
            customerName={confirmedCustomerName}
            loyaltySlot={
                menuLoyalty.program ? (
                    <LazyOrderConfirmationLoyalty
                        program={menuLoyalty.program}
                        token={menuLoyalty.token}
                    />
                ) : null
            }
        />
    )

    if (!acceptingOrders && !browsingClosed) {
        return (
            <>
                <ClosedRestaurantScreen
                    business={catalog.business}
                    scene={closed.scene}
                    eyebrow={closed.eyebrow}
                    title={closed.title}
                    message={closed.message}
                    nextOpenAt={ordering?.nextOpenAt}
                    note={
                        cart.totalItems > 0
                            ? 'Tu pedido no se envió, pero lo guardamos aquí para enviarlo más tarde.'
                            : null
                    }
                    onBrowse={() => {
                        setBrowsingClosed(true)
                        window.scrollTo({ top: 0 })
                    }}
                />
                {confirmation}
                {trackingBar}
            </>
        )
    }

    return (
        <main className="min-h-screen bg-[#F5F8FC] text-[#12234A]">
            <div className="mx-auto max-w-5xl px-4 py-5 pb-28 sm:px-6 sm:py-8 sm:pb-32">
                <MenuHeader
                    business={query.data.business}
                    closedNow={ordering ? !acceptingOrders : undefined}
                    closedLabel={closed.status}
                />
                {!acceptingOrders && (
                    <ClosedMenuBanner
                        title={closed.banner}
                        hint={closed.bannerHint}
                        nextOpenAt={ordering?.nextOpenAt}
                    />
                )}
                {menuLoyalty.program && (
                    <LazyLoyaltyMenuBand
                        program={menuLoyalty.program}
                        progress={menuLoyalty.quote?.programActive ? menuLoyalty.quote.card : null}
                        rewardReady={Boolean(menuLoyalty.reward && menuLoyalty.usable)}
                    />
                )}
                {menus.length > 0 ? (
                    <section className="mt-6" aria-label="Menús">
                        <div className="flex gap-2 overflow-x-auto pb-1">
                            {menus.map((item) => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => setMenuId(item.id)}
                                    className={`shrink-0 rounded-xl border px-4 py-2.5 text-sm font-bold ${item.id === menu?.id ? 'border-[#2451C5] bg-[#1E40AF] text-white' : 'border-[#DCE5F3] bg-white text-[#65738A]'}`}
                                >
                                    {item.name}
                                </button>
                            ))}
                        </div>
                        {menu?.description && (
                            <p className="mt-4 px-1 text-sm text-[#65738A]">{menu.description}</p>
                        )}
                        {categories.length > 0 ? (
                            <div className="mt-5">
                                <CategoryTabs
                                    categories={categories}
                                    activeCategory={activeCategory}
                                    onChange={selectCategory}
                                />
                                <div className="mt-5 space-y-5">
                                    {categories.map((category) => (
                                        <section
                                            key={category.id}
                                            id={`category-${category.id}`}
                                            className="scroll-mt-24 rounded-[24px] border border-[#DCE5F3] bg-white p-5 sm:p-7"
                                        >
                                            <div className={collapsedCategoryIds.has(category.id) ? '' : 'mb-5'}>
                                                <div className="flex items-start justify-between gap-4">
                                                    <div>
                                                        <p className="text-xs font-bold uppercase tracking-[.15em] text-[#8996A9]">
                                                            {category.products.length}{' '}
                                                            {category.products.length === 1
                                                                ? 'opción'
                                                                : 'opciones'}
                                                        </p>
                                                        <h2 className="mt-1 font-display text-xl text-[#12234A]">
                                                            {category.name}
                                                        </h2>
                                                        {category.description && (
                                                            <p className="mt-1 text-sm text-[#65738A]">
                                                                {category.description}
                                                            </p>
                                                        )}
                                                    </div>
                                                    <button
                                                        type="button"
                                                        aria-expanded={!collapsedCategoryIds.has(category.id)}
                                                        aria-controls={`category-products-${category.id}`}
                                                        onClick={() => toggleCategory(category.id)}
                                                        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#DCE5F3] bg-white px-3 py-2 text-xs font-bold text-[#2451C5] transition hover:border-[#9EB3D8] hover:bg-[#F4F7FF]"
                                                    >
                                                        {collapsedCategoryIds.has(category.id) ? (
                                                            <ChevronDown className="size-4" />
                                                        ) : (
                                                            <ChevronUp className="size-4" />
                                                        )}
                                                        {collapsedCategoryIds.has(category.id)
                                                            ? 'Mostrar'
                                                            : 'Minimizar'}
                                                    </button>
                                                </div>
                                            </div>
                                            {!collapsedCategoryIds.has(category.id) && (
                                                <div id={`category-products-${category.id}`}>
                                            {category.products.length > 0 ? (
                                                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
                                                            {category.products.map((item) => (
                                                    <ProductCard
                                                        key={item.id}
                                                        product={item}
                                                        readOnly={!acceptingOrders}
                                                        onSelect={() => {
                                                            setEditingLineKey(null)
                                                            setEditingSelections([])
                                                            setProduct(item)
                                                        }}
                                                                    onAdd={() => {
                                                                        cart.add(item)
                                                                        flyToCart({
                                                                            productId: item.id,
                                                                        })
                                                                    }}
                                                    />
                                                            ))}
                                                        </div>
                                            ) : (
                                                <CatalogEmptyState
                                                    kind="category"
                                                    categoryName={category.name}
                                                />
                                            )}
                                                </div>
                                            )}
                                        </section>
                                    ))}
                                </div>
                            </div>
                        ) : (
                            <CatalogEmptyState kind="menu" />
                        )}
                    </section>
                ) : (
                    <div className="mt-6 rounded-2xl border border-dashed border-[#DCE5F3] bg-white p-10 text-center">
                        <Utensils className="mx-auto text-[#2451C5]" />
                        <p className="mt-3 text-sm text-[#65738A]">
                            Este negocio todavía no tiene menús publicados.
                        </p>
                    </div>
                )}
            </div>
            {acceptingOrders && (
                <OrderDrawer
                    key={drawerGeneration}
                    lines={cart.lines}
                    totalItems={cart.totalItems}
                    total={priceChange?.currentSubtotal ?? cart.total}
                    open={orderOpen}
                    businessName={query.data.business.name}
                    businessId={query.data.business.id}
                    paymentCardAvailable={query.data.business.paymentCardAvailable ?? query.data.business.payment_card_available}
                    onChangeQuantity={cart.changeQuantity}
                    onEditLine={(line) => {
                        setEditingLineKey(line.key)
                        setEditingSelections(line.selections)
                        setEditingQuantity(line.quantity)
                        setEditingRemoved(line.removedIngredients ?? [])
                        setProduct(line.product)
                    }}
                    onOpen={() => setOrderOpen(true)}
                    onClose={() => {
                        setOrderOpen(false)
                        setOrderError(null)
                    }}
                    onCheckout={(customerName, customerPhone, notes, fulfillmentType, ignoreCustomerDiscount, acceptPriceChange, paymentMethod, delivery) => {
                        void sendWhatsAppOrder(customerName, customerPhone, notes, fulfillmentType, ignoreCustomerDiscount, acceptPriceChange, paymentMethod, delivery)
                    }}
                    deliveryAvailable={query.data.business.delivery?.enabled ?? false}
                    restaurantLocation={query.data.business.ubicationMaps}
                    deliveryFeeChange={deliveryFeeChange}
                    onCancelDeliveryFeeChange={() => setDeliveryFeeChange(null)}
                    loyalty={{
                        panel: <CheckoutLoyaltyPanel loyalty={menuLoyalty} />,
                        discount: menuLoyalty.discount,
                        label: menuLoyalty.reward?.label ?? null,
                        freeProduct: menuLoyalty.freeProduct,
                    }}
                    // El círculo de envío se queda hasta que la tarjeta de confirmación cubre el panel.
                    isSubmitting={isSubmittingOrder || (orderMorph !== null && orderOpen)}
                    submitRetrying={orderRetrying}
                    orderError={orderError}
                    couponApplicationError={couponApplicationError}
                    priceChange={priceChange}
                    onCancelPriceChange={() => {
                        void (async () => {
                            try {
                                const refreshedDiscounts = await query.discountsQuery.refetch()
                                cart.syncDiscounts(refreshedDiscounts.data ?? [])
                            } finally {
                                setPriceChange(null)
                            }
                        })()
                    }}
                />
            )}
            {acceptingOrders && (
                <LazyProductCustomizeDialog
                    key={`${product?.id ?? 'empty'}:${editingLineKey ?? 'new'}`}
                    product={product}
                    showPackaging
                    initialSelections={editingSelections}
                    editing={editingLineKey !== null}
                    initialQuantity={editingLineKey ? editingQuantity : 1}
                    withQuantity
                    recipe={publicRecipe(product)}
                    initialRemovedIngredients={editingLineKey ? editingRemoved : undefined}
                    onClose={() => {
                        setProduct(null)
                        setEditingLineKey(null)
                        setEditingSelections([])
                    }}
                    onAdd={(selections, details) => {
                        if (!product) return
                        const choice = {
                            quantity: details?.quantity ?? 1,
                            removedIngredients: details?.removedIngredients ?? [],
                        }
                        if (editingLineKey) cart.edit(editingLineKey, selections, choice)
                        else {
                            cart.add(product, selections, choice)
                            flyToCart({ productId: product.id })
                        }
                    }}
                />
            )}
            {confirmation}
            {trackingBar}
        </main>
    )
}
