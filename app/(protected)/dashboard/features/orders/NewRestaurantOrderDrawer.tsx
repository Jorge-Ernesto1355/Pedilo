'use client'

import { QuantityStepper } from '@/app/components/ui/QuantityStepper'
import { flyToCart } from '@/app/components/ui/cart/flyToCart'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
    AlertCircle,
    ArrowLeft,
    FolderOpen,
    History,
    LoaderCircle,
    PackageOpen,
    RotateCcw,
    ShoppingBag,
    Trash2,
    Utensils,
    WifiOff,
    X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useConnectivity } from '@/src/lib/offline/useConnectivity'
import type {
    PublicCatalog,
    PublicDiscountPrice,
    PublicProduct,
} from '@/app/menu/[slug]/features/public-menu/publicCatalog.types'
import { CategoryTabs } from '@/app/menu/[slug]/features/public-menu/CategoryTabs'
import { ProductCard } from '@/app/menu/[slug]/features/public-menu/ProductCard'
import {
    ProductCustomizeDialog,
    type CustomizeAddDetails,
    type CustomizeRecipe,
} from '@/app/menu/[slug]/features/public-menu/ProductCustomizeDialog'
import { removedIngredientsLabel } from '@/app/menu/[slug]/features/public-menu/removedIngredients'
import { useOrderCart } from '@/app/menu/[slug]/features/public-menu/useOrderCart'
import type { CartLine, CartSelection } from '@/app/menu/[slug]/features/public-menu/types'
import {
    isValidPhone,
    PHONE_DIGITS,
    phoneLengthHint,
    sanitizePhoneInput,
} from '@/src/lib/validation/phone'
import { isInteractiveTarget, isPlainEnter } from './keyboard'
import { useCustomers } from '../customers/useCustomers'
import { NewOrderLoyaltyReward } from './loyalty/NewOrderLoyaltyReward'
import { useEnqueueRestaurantOrder } from './outbox/useOrderOutbox'
import type { OrderDraft } from './outbox/orderOutboxStore'
import { newOrderKey, withTimeout } from './outbox/outboxPolicy'
import {
    clearOrderDraft,
    loadOrderDraft,
    orderDraftKey,
    saveOrderDraft,
} from './outbox/orderDraftStorage'
import { CompactProductCard } from './CompactProductCard'
import { MobileCartBar } from './MobileCartBar'
import { CartLineActions } from './CartLineActions'
import { useIsSmallScreen } from './useIsSmallScreen'
import { MobilePortal } from './MobilePortal'
import {
    NEW_ORDER_COLUMNS,
    NEW_ORDER_ENTER,
    NEW_ORDER_OVERLAY,
    NEW_ORDER_PANEL,
    NEW_ORDER_PRODUCT_GRID,
    newOrderSkeletonJustShown,
} from './newOrderLayout'
import type { Order, RestaurantFulfillmentType } from '@/src/lib/api/order-types'
import { packagingTotal } from '@/src/lib/orders/packaging'
import { PackagingLine, formatPackagingMoney } from './PackagingLine'
import { effectiveRecipeLines, useRecipe } from '@/app/(protected)/dashboard/inventory/useInventory'
import { formatQuantity } from '@/app/(protected)/dashboard/inventory/inventoryFormat'
import { RECIPE_PREFETCH_STALE_MS, useVisibleRecipePrefetch } from './useVisibleRecipePrefetch'
import { orderCatalogQueryOptions } from './orderCatalog'
import { mostOrderedQueryOptions } from './mostOrdered'
import { canQuickAdd, catalogEntries } from './quickOrder'
import { MostOrderedRow, ProductQuickSearch } from './QuickCapture'
import { RepeatLastOrderPanel, type RepeatedOrder } from './RepeatLastOrderPanel'

const CUSTOMER_NAME_MAX_LENGTH = 80
const CUSTOMER_NOTES_MAX_LENGTH = 200
/** Revisar descuentos no puede dejar colgado "Crear orden" (p. ej. sin conexión). */
const DISCOUNT_CHECK_TIMEOUT_MS = 4_000
/**
 * La revisión de descuentos empieza al pasar a "Datos del cliente"; al crear la orden se usa esa
 * misma respuesta si es de hace menos de esto (si no, se vuelve a consultar).
 */
const DISCOUNT_CHECK_REUSE_MS = 60_000
/** El borrador se guarda poco después de cada cambio. */
const DRAFT_SAVE_DELAY_MS = 300

function catalogDiscountPrices(catalog: PublicCatalog | undefined): PublicDiscountPrice[] {
    return (
        catalog?.menus.flatMap((menu) =>
            menu.categories.flatMap((category) =>
                category.products.map((product) => {
                    const original = Number(
                        product.priceOriginal ?? product.price_original ?? product.price,
                    )
                    const final = Number(product.priceFinal ?? product.price_final ?? product.price)
                    return {
                        productId: product.id,
                        priceOriginal: original,
                        priceFinal: final,
                        price_original: original,
                        price_final: final,
                        discount: product.discount ?? null,
                    }
                }),
            ),
        ) ?? []
    )
}

function lineUnitPrice(product: PublicProduct, selections: CartSelection[]) {
    return (
        Number(product.priceFinal ?? product.price_final ?? product.price) +
        selections.reduce((total, selection) => total + selection.price * selection.quantity, 0)
    )
}

function useRestaurantCatalog(enabled: boolean) {
    const businessId = useAuthStore((state) => state.user?.businessId)
    // Si ya se precargó (ver useWarmNewOrder), se pinta al instante y se revalida en segundo
    // plano: un cambio reciente en el menú aparece sin esperar.
    return useQuery({
        ...orderCatalogQueryOptions(businessId),
        enabled: enabled && Boolean(businessId),
        refetchOnMount: 'always',
    })
}

/** Mesa para la que el mesero captura el pedido (entra ya aceptado a su cuenta). */
export type OrderDrawerTable = { id: string; number: number; sessionId: string | null }

export function NewRestaurantOrderDrawer({
    open,
    onClose,
    table,
    initialDraft,
    recoveryTitle = 'Esta orden no se pudo crear.',
    recoveryNotice,
    onSubmitted,
}: {
    open: boolean
    onClose: () => void
    table?: OrderDrawerTable
    /** Orden rechazada que se corrige: se abre con todo lo que se había capturado. */
    initialDraft?: OrderDraft
    /** Encabezado del aviso al corregirla. */
    recoveryTitle?: string
    /** Por qué la rechazó el servidor. */
    recoveryNotice?: string
    /** La orden ya quedó en la bandeja de envío. */
    onSubmitted?: () => void
}) {
    const catalog = useRestaurantCatalog(open)
    // Sin internet se captura con lo guardado en el dispositivo: catálogo y recetas ya vistas.
    const { online } = useConnectivity()
    const isSmall = useIsSmallScreen()
    // Cada apertura entra animada. Solo la primera se la salta si el skeleton ya la hizo
    // (el panel aún se estaba descargando).
    const [animateEnter, setAnimateEnter] = useState(() => !newOrderSkeletonJustShown())
    if (!open && !animateEnter) setAnimateEnter(true)
    const userId = useAuthStore((state) => state.user?.id)
    const businessId = useAuthStore((state) => state.user?.businessId)
    // Al corregir una orden rechazada no se usa (ni se pisa) el borrador de la captura normal.
    const draftKey = initialDraft ? null : orderDraftKey(userId, businessId, table?.id)
    // Lo que se estaba capturando antes de cerrar el panel o recargar la página.
    const [restoredDraft, setRestoredDraft] = useState<OrderDraft | null>(() =>
        initialDraft ? null : loadOrderDraft(draftKey),
    )
    const startingDraft = initialDraft ?? restoredDraft
    // El mismo producto puede ir en varias líneas; solo los toques rápidos seguidos se suman.
    const cart = useOrderCart(startingDraft?.lines, { separateLines: true })
    const enqueueOrder = useEnqueueRestaurantOrder()
    const [checkingDiscounts, setCheckingDiscounts] = useState(false)
    const [step, setStep] = useState<1 | 2>(1)
    const [menuId, setMenuId] = useState('')
    const [activeCategory, setActiveCategory] = useState('')
    const [customizing, setCustomizing] = useState<PublicProduct | null>(null)
    // Renglón del carrito que se está editando (mismo modal, prellenado con lo ya elegido).
    const [editingLine, setEditingLine] = useState<CartLine | null>(null)
    // Lo que se agregó con un toque, para lectores de pantalla (el carrito ya lo muestra).
    const [addedAnnouncement, setAddedAnnouncement] = useState('')
    const [repeatOpen, setRepeatOpen] = useState(false)
    const [repeatNotice, setRepeatNotice] = useState<{ text: string; skipped: string[] } | null>(
        null,
    )
    // Receta del producto que se personaliza (la misma de Inventario, solo lectura).
    const customizingRecipe = useRecipe(
        customizing ? { kind: 'products', id: customizing.id } : null,
        // Si ya se precargó al verse en pantalla, el modal la usa sin volver a pedirla.
        { staleTime: RECIPE_PREFETCH_STALE_MS },
    )
    // Primero el catálogo; ya pintado, solo las recetas de los productos que se están viendo.
    const catalogListRef = useRef<HTMLDivElement>(null)
    useVisibleRecipePrefetch(catalogListRef, open && catalog.isSuccess && step === 1)
    const recipe: CustomizeRecipe = {
        // Su receta propia y la de sus recetas globales: todo se puede quitar ("Sin cebolla").
        ingredients: customizingRecipe.data
            ? effectiveRecipeLines(customizingRecipe.data).map((line) => ({
                  ingredientId: line.ingredientId,
                  name: line.ingredientName,
                  quantityLabel: formatQuantity(line.quantity, line.unit),
              }))
            : undefined,
        isLoading: customizingRecipe.isLoading,
        isError: customizingRecipe.isError,
        onRetry: () => void customizingRecipe.refetch(),
        unavailableMessage:
            !online && !customizingRecipe.data
                ? 'Sin conexión: la receta de este producto no está guardada en el dispositivo, así que no se pueden quitar ingredientes. Usa la nota del producto para indicarlo.'
                : undefined,
    }
    const [customerName, setCustomerName] = useState(startingDraft?.customerName ?? '')
    const [customerPhone, setCustomerPhone] = useState(startingDraft?.customerPhone ?? '')
    const [loyaltyRewardId, setLoyaltyRewardId] = useState<string | null>(
        startingDraft?.loyaltyRewardId ?? null,
    )
    const [notes, setNotes] = useState(startingDraft?.notes ?? '')
    const [fulfillmentType, setFulfillmentType] = useState<RestaurantFulfillmentType>(
        startingDraft?.fulfillmentType ?? 'DINE_IN',
    )
    const [packagingWaived, setPackagingWaived] = useState(startingDraft?.packagingWaived ?? false)
    // Desechables de esta orden si es para llevar (los confirma el servidor al crearla).
    const packagingFee = packagingTotal(
        cart.lines.map((line) => ({
            packagingPrice: line.product.packagingPrice,
            quantity: line.quantity,
        })),
    )
    const chargedPackaging =
        !table && fulfillmentType === 'PICKUP' && !packagingWaived ? packagingFee : 0
    const [error, setError] = useState<string | null>(null)
    const [priceChange, setPriceChange] = useState<{
        expectedSubtotal: number
        currentSubtotal: number
        difference: number
    } | null>(null)
    const menus = useMemo(
        () => catalog.data?.menus.filter((menu) => menu.isActive) ?? [],
        [catalog.data],
    )
    const selectedMenu = menus.find((menu) => menu.id === menuId) ?? menus[0]
    // Todo lo disponible de los menús activos: búsqueda, «Lo más pedido» y repetir pedidos.
    const entries = useMemo(() => catalogEntries(menus), [menus])
    const mostOrdered = useQuery({
        ...mostOrderedQueryOptions(businessId),
        enabled: open && catalog.isSuccess && Boolean(businessId),
    })
    const categories = useMemo(
        () =>
            selectedMenu?.categories
                .filter((category) => category.isActive)
                .sort((a, b) => a.sortOrder - b.sortOrder) ?? [],
        [selectedMenu],
    )
    const selectedCategory =
        categories.find((category) => category.id === activeCategory) ?? categories[0]
    const phoneValid = !customerPhone || isValidPhone(customerPhone)

    function reset() {
        cart.clear()
        setStep(1)
        setCustomerName('')
        setCustomerPhone('')
        setNotes('')
        setFulfillmentType('DINE_IN')
        setPackagingWaived(false)
        setLoyaltyRewardId(null)
        setError(null)
        setPriceChange(null)
        setCustomizing(null)
        setEditingLine(null)
        setRepeatOpen(false)
        setRepeatNotice(null)
    }

    // Borrador autoguardado: cerrar el panel por accidente o recargar no pierde la captura.
    const draft: OrderDraft = {
        lines: cart.lines,
        customerName,
        customerPhone,
        notes,
        fulfillmentType,
        loyaltyRewardId,
        ...(packagingWaived ? { packagingWaived } : {}),
        ...(table ? { table } : {}),
    }
    const latestDraft = useRef(draft)
    useEffect(() => {
        latestDraft.current = draft
    })
    // Ya enviada, la orden vive en la bandeja: el borrador no debe reaparecer.
    const draftDone = useRef(false)
    const draftJson = JSON.stringify(draft)
    useEffect(() => {
        if (!draftKey || draftDone.current) return
        const timer = window.setTimeout(
            () => saveOrderDraft(draftKey, latestDraft.current),
            DRAFT_SAVE_DELAY_MS,
        )
        return () => window.clearTimeout(timer)
    }, [draftKey, draftJson])
    useEffect(() => {
        if (!draftKey) return
        const flush = () => {
            if (!draftDone.current) saveOrderDraft(draftKey, latestDraft.current)
        }
        window.addEventListener('pagehide', flush)
        return () => {
            window.removeEventListener('pagehide', flush)
            // Se cerró el panel: lo último capturado queda guardado.
            flush()
        }
    }, [draftKey])

    function startOver() {
        clearOrderDraft(draftKey)
        setRestoredDraft(null)
        reset()
    }

    function close() {
        onClose()
    }

    function addProduct(
        product: PublicProduct,
        selections: CartSelection[] = [],
        details?: CustomizeAddDetails,
    ) {
        cart.add(product, selections, details)
        flyToCart({ productId: product.id })
        setCustomizing(null)
    }

    function editLine(line: CartLine) {
        setEditingLine(line)
        setCustomizing(line.product)
    }

    function closeCustomize() {
        setCustomizing(null)
        setEditingLine(null)
    }

    /** Un toque: sin opciones que elegir entra directo al carrito; con opciones abre el modal. */
    function pickProduct(product: PublicProduct) {
        if (!canQuickAdd(product)) {
            setCustomizing(product)
            return
        }
        quickAddProduct(product)
    }

    /**
     * Agrega el producto tal cual, sin abrir el modal (también si tiene extras opcionales).
     * Toques seguidos (menos de 1 s entre uno y otro) suman; con pausa, línea aparte.
     * `fly: false`: sin la animación de volar al carrito (el botón «Agregar al carrito» de las
     * tarjetas no la lleva, a petición del negocio).
     */
    function quickAddProduct(product: PublicProduct, { fly = true }: { fly?: boolean } = {}) {
        cart.add(product, [], { quick: true })
        if (fly) flyToCart({ productId: product.id })
        setAddedAnnouncement(`${product.name} agregado al carrito.`)
    }

    function applyRepeatedOrder({ customer, lines, skipped, orderedAt }: RepeatedOrder) {
        lines.forEach((line) =>
            cart.add(line.product, line.selections, {
                quantity: line.quantity,
                removedIngredients: line.removedIngredients,
            }),
        )
        setCustomerName(customer.name)
        setCustomerPhone(customer.phone)
        setLoyaltyRewardId(null)
        setRepeatOpen(false)
        const units = lines.reduce((total, line) => total + line.quantity, 0)
        const date = orderedAt
            ? ` del ${new Date(orderedAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}`
            : ''
        setRepeatNotice({
            text: `Agregamos el último pedido de ${customer.name}${date}: ${units === 1 ? '1 producto' : `${units} productos`}. Puedes ajustarlo antes de continuar.`,
            skipped,
        })
    }

    // Evita crear dos pedidos si se pulsa dos veces mientras se verifican los descuentos.
    const creatingRef = useRef(false)

    // Los descuentos se vuelven a consultar en cuanto se pasa a "Datos del cliente": mientras se
    // capturan nombre y teléfono la respuesta llega, y "Crear orden" ya no espera a la red.
    const discountCheckRef = useRef<{
        at: number
        settled: boolean
        promise: ReturnType<typeof catalog.refetch>
    } | null>(null)
    const refetchCatalog = catalog.refetch
    const startDiscountCheck = useCallback(() => {
        const check = { at: Date.now(), settled: false, promise: refetchCatalog() }
        const settle = () => {
            check.settled = true
        }
        void check.promise.then(settle, settle)
        discountCheckRef.current = check
        return check
    }, [refetchCatalog])
    const cartHasDiscounts = cart.lines.some((line) => line.product.discount)
    useEffect(() => {
        if (!open || step !== 2 || !online || !cartHasDiscounts) return
        startDiscountCheck()
    }, [open, step, online, cartHasDiscounts, startDiscountCheck])

    // Escape cierra el panel (como la ✕; lo capturado queda en el borrador). Antes se respeta lo
    // que ya usa Escape dentro: limpiar la búsqueda, cerrar «Repetir pedido», las sugerencias de
    // nombre (marcan el evento con preventDefault), el carrito del celular (lo detiene) y
    // cualquier diálogo abierto encima (personalizar producto, confirmaciones).
    const sectionRef = useRef<HTMLElement>(null)
    useEffect(() => {
        if (!open) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
            if (customizing) return
            const dialogAbove = [
                ...document.querySelectorAll('[role="dialog"][aria-modal="true"]'),
            ].some((dialog) => dialog !== sectionRef.current)
            if (dialogAbove) return
            event.preventDefault()
            onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [open, customizing, onClose])

    // Con teclado: Enter en los productos pasa a "Datos del cliente" (como "Continuar"), salvo
    // que el modal de un producto esté abierto o el foco esté en un campo o botón.
    useEffect(() => {
        if (!open || step !== 1 || customizing) return
        const onKeyDown = (event: KeyboardEvent) => {
            if (!isPlainEnter(event) || isInteractiveTarget(event.target)) return
            if (cart.lines.length === 0) return
            event.preventDefault()
            setStep(2)
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [open, step, customizing, cart.lines.length])

    async function createOrder(skipPriceValidation = false) {
        if (creatingRef.current) return
        creatingRef.current = true
        try {
            await submitOrder(skipPriceValidation)
        } finally {
            creatingRef.current = false
        }
    }

    async function submitOrder(skipPriceValidation: boolean) {
        if (cart.lines.length === 0 || !phoneValid) return
        setError(null)
        if (!userId || !businessId) {
            setError(
                'No encontramos el negocio de tu cuenta. Recarga la página; tu orden sigue aquí.',
            )
            return
        }
        // Sin conexión no se puede revisar: el servidor recalcula los precios de todos modos.
        const canCheckDiscounts = online
        if (
            !skipPriceValidation &&
            canCheckDiscounts &&
            cart.lines.some((line) => line.product.discount)
        ) {
            const started = discountCheckRef.current
            discountCheckRef.current = null
            const check =
                started && Date.now() - started.at < DISCOUNT_CHECK_REUSE_MS
                    ? started
                    : startDiscountCheck()
            // Si la respuesta ya llegó no se muestra "revisando" ni por un instante.
            if (!check.settled) setCheckingDiscounts(true)
            try {
                const refreshedCatalog = await withTimeout(check.promise, DISCOUNT_CHECK_TIMEOUT_MS)
                const refreshedPrices = catalogDiscountPrices(
                    refreshedCatalog?.isSuccess ? refreshedCatalog.data : undefined,
                )
                const refreshedByProduct = new Map(
                    refreshedPrices.map((product) => [product.productId, product]),
                )
                const currentSubtotal = cart.lines.reduce((total, line) => {
                    const refreshedProduct = refreshedByProduct.get(line.product.id)
                    if (!refreshedProduct) return total + line.unitPrice * line.quantity
                    return (
                        total +
                        lineUnitPrice(
                            {
                                ...line.product,
                                price: refreshedProduct.priceFinal,
                                priceFinal: refreshedProduct.priceFinal,
                                price_final: refreshedProduct.price_final,
                            },
                            line.selections,
                        ) *
                            line.quantity
                    )
                }, 0)
                // Sin catálogo nuevo (tardó o falló) no hay con qué comparar: se sigue.
                if (refreshedPrices.length > 0 && Math.abs(currentSubtotal - cart.total) > 0.001) {
                    cart.syncDiscounts(refreshedPrices)
                    setPriceChange({
                        expectedSubtotal: cart.total,
                        currentSubtotal,
                        difference: currentSubtotal - cart.total,
                    })
                    return
                }
            } catch {
                // No poder revisar los descuentos no impide crear la orden: el total final lo
                // calcula el servidor y es el que se ve en la tarjeta.
            } finally {
                setCheckingDiscounts(false)
            }
        }
        setPriceChange(null)
        // Un pedido de mesa siempre es para comer aquí (el servidor rechaza "para llevar").
        const orderFulfillment: RestaurantFulfillmentType = table ? 'DINE_IN' : fulfillmentType
        const createdAt = new Date().toISOString()
        const idempotencyKey = newOrderKey()
        const optimisticOrder: Order = {
            id: `optimistic-${idempotencyKey}`,
            businessId,
            orderNumber: 0,
            status: 'PENDING',
            source: 'RESTAURANT',
            customerId: null,
            subtotal: cart.total,
            discountAmount: 0,
            total: cart.total + chargedPackaging,
            packagingFee: chargedPackaging,
            packagingWaived: orderFulfillment === 'PICKUP' && packagingWaived,
            customerName: customerName.trim() || null,
            customerPhone: customerPhone.trim() || null,
            notes: notes.trim() || null,
            fulfillmentType: orderFulfillment,
            items: cart.lines.map((line) => ({
                id: `${idempotencyKey}-${line.key}`,
                productId: line.product.id,
                productName: line.product.name,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                subtotal: line.unitPrice * line.quantity,
                ...(orderFulfillment === 'PICKUP'
                    ? { packagingUnitPrice: Number(line.product.packagingPrice ?? 0) }
                    : {}),
                options: line.selections.map((selection) => ({
                    id: selection.id,
                    name: selection.name,
                    price: selection.price,
                })),
                ...(line.removedIngredients?.length
                    ? { removedIngredients: line.removedIngredients }
                    : {}),
                ...(line.note ? { notes: line.note } : {}),
            })),
            statusHistory: [{ status: 'PENDING', createdAt }],
            createdAt,
            updatedAt: createdAt,
            creationState: 'pending',
            ...(table
                ? { table: { id: table.id, number: table.number }, tableSessionId: table.sessionId }
                : {}),
        }
        const payload = {
            ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
            ...(customerPhone.trim() ? { customerPhone: customerPhone.trim() } : {}),
            ...(notes.trim() ? { notes: notes.trim() } : {}),
            fulfillmentType: orderFulfillment,
            ...(loyaltyRewardId && customerPhone.trim() ? { loyaltyRewardId } : {}),
            ...(table ? { tableId: table.id } : {}),
            ...(orderFulfillment === 'PICKUP' && packagingWaived ? { packagingWaived: true } : {}),
            items: cart.lines.map((line) => ({
                productId: line.product.id,
                quantity: line.quantity,
                optionIds: line.selections.flatMap((selection) =>
                    selection.kind !== 'combo-choice'
                        ? Array.from({ length: selection.quantity }, () => selection.id)
                        : [],
                ),
                ...(line.selections.some((selection) => selection.kind === 'combo-choice')
                    ? {
                          comboChoiceIds: line.selections
                              .filter((selection) => selection.kind === 'combo-choice')
                              .flatMap((selection) =>
                                  Array.from({ length: selection.quantity }, () => selection.id),
                              ),
                      }
                    : {}),
                ...(line.removedIngredients?.length
                    ? {
                          removedIngredientIds: line.removedIngredients.map(
                              (removed) => removed.ingredientId,
                          ),
                      }
                    : {}),
                ...(line.note ? { notes: line.note } : {}),
            })),
        }
        // Primero queda guardada en la bandeja (sobrevive a fallos, recargas y sesión vencida)
        // y después se envía; si algo falla se reintenta o se corrige, nunca se pierde.
        enqueueOrder({
            id: idempotencyKey,
            userId,
            businessId,
            payload,
            optimisticOrder,
            draft: { ...draft, fulfillmentType: orderFulfillment },
        })
        draftDone.current = true
        clearOrderDraft(draftKey)
        onSubmitted?.()
        reset()
        onClose()
    }

    if (!open) return null

    return (
        <MobilePortal always>
            <div
                className={NEW_ORDER_OVERLAY}
                role="presentation"
            >
                <section
                    ref={sectionRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="new-restaurant-order-title"
                    className={`${NEW_ORDER_PANEL} ${animateEnter ? NEW_ORDER_ENTER : ''}`}
                >
                    <header
                        className={`flex shrink-0 items-center justify-between gap-4 border-b border-[#E8EEF6] bg-white px-4 py-3 sm:items-start sm:px-7 sm:py-4 ${isSmall ? 'pt-[max(0.75rem,env(safe-area-inset-top))]' : ''}`}
                    >
                        <div>
                            <p className="hidden text-xs font-bold uppercase tracking-[.15em] text-[#2451C5] sm:block">
                                Captura rápida
                            </p>
                            <h2
                                id="new-restaurant-order-title"
                                className="font-display text-xl tracking-[-.04em] text-[#12234A] sm:mt-1 sm:text-2xl"
                            >
                                {table ? `Nueva orden · Mesa ${table.number}` : 'Nueva orden'}
                            </h2>
                            <p
                                className={`mt-1 text-sm text-[#65738A] ${step === 1 ? 'hidden sm:block' : ''}`}
                            >
                                {step === 1
                                    ? 'Selecciona los productos y revisa el carrito.'
                                    : 'Completa los datos disponibles del cliente.'}
                            </p>
                            {!online && (
                                <p
                                    role="status"
                                    data-cy="new-order-offline"
                                    className="mt-2 inline-flex items-start gap-1.5 rounded-lg bg-[#FFF9E8] px-2.5 py-1.5 text-xs font-semibold leading-5 text-[#6E4B00]"
                                >
                                    <WifiOff
                                        className="mt-0.5 size-3.5 shrink-0"
                                        aria-hidden="true"
                                    />
                                    Sin conexión: la orden se guarda en este dispositivo y se envía
                                    sola cuando vuelva el internet.
                                </p>
                            )}
                        </div>
                        <button
                            data-tooltip="Cierra la nueva orden"
                            type="button"
                            onClick={close}
                            aria-label="Cerrar nueva orden"
                            className="grid size-9 place-items-center rounded-lg text-[#8996A9] transition hover:bg-[#F5F8FC] hover:text-[#12234A]"
                        >
                            <X className="size-4" />
                        </button>
                    </header>
                    {initialDraft ? (
                        <div
                            role="alert"
                            data-cy="new-order-recovery-notice"
                            className="flex shrink-0 items-start gap-3 border-b border-[#F3C2BD] bg-[#FFF8F7] px-4 py-3 sm:px-7"
                        >
                            <AlertCircle
                                className="mt-0.5 size-4 shrink-0 text-[#B42318]"
                                aria-hidden="true"
                            />
                            <p className="text-sm leading-5 text-[#8F1D14]">
                                <strong className="font-bold">{recoveryTitle}</strong>{' '}
                                {recoveryNotice ? `${recoveryNotice} ` : ''}
                                Todo lo capturado sigue aquí: corrige lo necesario y vuelve a
                                enviarla.
                            </p>
                        </div>
                    ) : restoredDraft ? (
                        <div
                            role="status"
                            data-cy="new-order-draft-restored"
                            className="flex shrink-0 items-center gap-3 border-b border-[#DCE5F3] bg-[#EEF3FF] px-4 py-2.5 sm:px-7"
                        >
                            <History
                                className="size-4 shrink-0 text-[#2451C5]"
                                aria-hidden="true"
                            />
                            <p className="min-w-0 flex-1 text-sm leading-5 text-[#243556]">
                                Retomamos la orden que estabas capturando.
                            </p>
                            <button
                                type="button"
                                onClick={startOver}
                                className="shrink-0 rounded-lg px-2.5 py-1.5 text-sm font-bold text-[#2451C5] hover:bg-white"
                            >
                                Empezar de cero
                            </button>
                        </div>
                    ) : null}
                    {step === 1 ? (
                        <div
                            className={
                                isSmall
                                    ? 'flex min-h-0 flex-1 flex-col'
                                    : // Pantalla completa. Con dos columnas (lg) cada una se desplaza
                                      // sola: el carrito ocupa todo el alto y no se va al bajar por el
                                      // catálogo.
                                      `grid min-h-0 flex-1 overflow-y-auto ${NEW_ORDER_COLUMNS} lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden`
                            }
                        >
                            <div
                                ref={catalogListRef}
                                className={`min-w-0 overflow-y-auto ${isSmall ? 'min-h-0 flex-1 space-y-3 p-3' : 'space-y-5 p-5 sm:p-7'}`}
                            >
                                {catalog.isPending && !online ? (
                                    <div
                                        role="status"
                                        data-cy="new-order-offline-catalog"
                                        className="rounded-2xl border border-[#F1C46A] bg-[#FFF9E8] p-5 text-sm text-[#6E4B00]"
                                    >
                                        <WifiOff className="mb-2 size-5" aria-hidden="true" />
                                        <p className="font-bold">Sin conexión</p>
                                        <p className="mt-1 leading-5">
                                            Este dispositivo todavía no tiene tu catálogo guardado.
                                            Abre «Nueva orden» una vez con internet y después podrás
                                            capturar aunque se vaya la conexión.
                                        </p>
                                    </div>
                                ) : catalog.isLoading ? (
                                    <RestaurantCatalogSkeleton />
                                ) : catalog.isError && !catalog.data ? (
                                    <div className="rounded-2xl border border-[#F3C2BD] bg-[#FFF8F7] p-5 text-sm text-[#B42318]">
                                        <AlertCircle className="mb-2 size-5" />
                                        No pudimos cargar los productos de tu catálogo.
                                    </div>
                                ) : menus.length === 0 ? (
                                    <EmptyCatalogState
                                        icon={FolderOpen}
                                        title="Tu catálogo está vacío"
                                        description="Agrega un menú y sus categorías para empezar a crear la orden."
                                    />
                                ) : (
                                    <ProductQuickSearch
                                        entries={entries}
                                        onPick={pickProduct}
                                        onSubmitEmpty={() => cart.lines.length > 0 && setStep(2)}
                                        // En el celular no se abre el teclado solo.
                                        autoFocus={!isSmall}
                                        trailing={
                                            // Repetir busca el último pedido en el servidor.
                                            table || !online ? null : (
                                                <button
                                                    type="button"
                                                    data-cy="new-order-repeat-toggle"
                                                    aria-expanded={repeatOpen}
                                                    onClick={() => setRepeatOpen((value) => !value)}
                                                    className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-bold transition ${repeatOpen ? 'border-[#2451C5] bg-[#EEF3FF] text-[#2451C5]' : 'border-[#D7E1EF] bg-white text-[#243556] hover:border-[#B9CDFD]'}`}
                                                >
                                                    <RotateCcw
                                                        className="size-4"
                                                        aria-hidden="true"
                                                    />
                                                    <span className="hidden sm:inline">
                                                        Repetir pedido
                                                    </span>
                                                    <span className="sr-only sm:hidden">
                                                        Repetir pedido
                                                    </span>
                                                </button>
                                            )
                                        }
                                    >
                                        {repeatOpen && (
                                            <RepeatLastOrderPanel
                                                menus={menus}
                                                onRepeat={applyRepeatedOrder}
                                                onClose={() => setRepeatOpen(false)}
                                            />
                                        )}
                                        {repeatNotice && (
                                            <div
                                                role="status"
                                                data-cy="new-order-repeat-notice"
                                                className="flex items-start gap-3 rounded-2xl border border-[#DCE5F3] bg-[#EEF3FF] px-4 py-3"
                                            >
                                                <History
                                                    className="mt-0.5 size-4 shrink-0 text-[#2451C5]"
                                                    aria-hidden="true"
                                                />
                                                <div className="min-w-0 flex-1 text-sm leading-5 text-[#243556]">
                                                    <p>{repeatNotice.text}</p>
                                                    {repeatNotice.skipped.length > 0 && (
                                                        <p className="mt-1 text-[#8F1D14]">
                                                            No se pudo repetir tal cual:{' '}
                                                            {repeatNotice.skipped.join(', ')}.
                                                            Agrégalo desde el catálogo si lo quiere.
                                                        </p>
                                                    )}
                                                </div>
                                                <button
                                                    data-tooltip="Oculta este aviso"
                                                    type="button"
                                                    onClick={() => setRepeatNotice(null)}
                                                    aria-label="Ocultar aviso"
                                                    className="grid size-7 shrink-0 place-items-center rounded-lg text-[#65738A] hover:bg-white"
                                                >
                                                    <X className="size-4" />
                                                </button>
                                            </div>
                                        )}
                                        <MostOrderedRow
                                            mostOrdered={mostOrdered.data}
                                            entries={entries}
                                            onPick={pickProduct}
                                        />
                                        {!(isSmall && menus.length < 2) && (
                                            <div
                                                className="flex items-center gap-2 overflow-x-auto pb-1"
                                                aria-label="Menús"
                                            >
                                                {menus.map((menu) => (
                                                    <button
                                                        key={menu.id}
                                                        type="button"
                                                        onClick={() => {
                                                            setMenuId(menu.id)
                                                            setActiveCategory('')
                                                        }}
                                                        className={`shrink-0 rounded-xl border px-3.5 py-2 text-sm font-bold transition ${selectedMenu?.id === menu.id ? 'border-[#2451C5] bg-[#2451C5] text-white' : 'border-[#D7E1EF] bg-white text-[#65738A] hover:border-[#B9CDFD]'}`}
                                                    >
                                                        {menu.name}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        {categories.length > 0 && (
                                            <CategoryTabs
                                                categories={categories}
                                                activeCategory={selectedCategory?.id ?? ''}
                                                onChange={setActiveCategory}
                                                stickyOnMobile={false}
                                            />
                                        )}
                                        {categories.length === 0 ? (
                                            <EmptyCatalogState
                                                icon={FolderOpen}
                                                title="Este menú aún no tiene categorías"
                                                description="Agrega una categoría para empezar a crear la orden."
                                            />
                                        ) : (
                                            <div className={isSmall ? undefined : 'space-y-8'}>
                                                {(isSmall && selectedCategory
                                                    ? [selectedCategory]
                                                    : categories
                                                ).map((category) => {
                                                    const availableProducts =
                                                        category.products.filter(
                                                            (product) => product.isAvailable,
                                                        )
                                                    return (
                                                        <section
                                                            key={category.id}
                                                            id={`restaurant-category-${category.id}`}
                                                        >
                                                            {!isSmall && (
                                                                <div className="mb-3">
                                                                    <h3 className="font-display text-xl text-[#12234A]">
                                                                        {category.name}
                                                                    </h3>
                                                                    {category.description && (
                                                                        <p className="mt-1 text-sm text-[#65738A]">
                                                                            {category.description}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                            )}
                                                            <div
                                                                // Las tarjetas ya llevan su borde: la caja solo enmarca el vacío.
                                                                className={
                                                                    isSmall ||
                                                                    availableProducts.length > 0
                                                                        ? undefined
                                                                        : 'rounded-2xl border border-[#DCE5F3] bg-white px-5 py-5'
                                                                }
                                                            >
                                                                {availableProducts.length === 0 ? (
                                                                    <EmptyCatalogState
                                                                        icon={PackageOpen}
                                                                        title="Esta categoría está vacía"
                                                                        description="Cuando agregues productos disponibles aparecerán aquí."
                                                                        compact
                                                                    />
                                                                ) : (
                                                                    <div
                                                                        className={
                                                                            isSmall
                                                                                ? 'grid grid-cols-2 gap-2'
                                                                                : NEW_ORDER_PRODUCT_GRID
                                                                        }
                                                                    >
                                                                        {availableProducts.map(
                                                                            (product) => {
                                                                                const select = () =>
                                                                                    setCustomizing(
                                                                                        product,
                                                                                    )
                                                                                return isSmall ? (
                                                                                    <CompactProductCard
                                                                                        key={
                                                                                            product.id
                                                                                        }
                                                                                        product={
                                                                                            product
                                                                                        }
                                                                                        onSelect={
                                                                                            select
                                                                                        }
                                                                                        // La tarjeta abre receta y extras; «Agregar» es un toque.
                                                                                        onAdd={() =>
                                                                                            pickProduct(
                                                                                                product,
                                                                                            )
                                                                                        }
                                                                                        detailsOnCardClick
                                                                                    />
                                                                                ) : (
                                                                                    // Como el menú público: foto arriba y datos abajo. «Opciones»
                                                                                    // abre el modal; «Agregar» lo pone tal cual sin abrirlo.
                                                                                    <ProductCard
                                                                                        key={
                                                                                            product.id
                                                                                        }
                                                                                        layout="card"
                                                                                        product={
                                                                                            product
                                                                                        }
                                                                                        onSelect={
                                                                                            select
                                                                                        }
                                                                                        onAdd={() =>
                                                                                            quickAddProduct(
                                                                                                product,
                                                                                                {
                                                                                                    fly: false,
                                                                                                },
                                                                                            )
                                                                                        }
                                                                                        detailsOnCardClick
                                                                                    />
                                                                                )
                                                                            },
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </section>
                                                    )
                                                })}
                                            </div>
                                        )}
                                    </ProductQuickSearch>
                                )}
                                <p role="status" className="sr-only">
                                    {addedAnnouncement}
                                </p>
                            </div>
                            {isSmall ? (
                                <MobileCartBar
                                    cart={cart}
                                    onEditLine={editLine}
                                    onContinue={() => cart.lines.length > 0 && setStep(2)}
                                />
                            ) : (
                                <CartSummary
                                    cart={cart}
                                    onEditLine={editLine}
                                    onChangeQuantity={cart.changeQuantity}
                                    onContinue={() => cart.lines.length > 0 && setStep(2)}
                                />
                            )}
                        </div>
                    ) : (
                        <CustomerStep
                            customerName={customerName}
                            customerPhone={customerPhone}
                            notes={notes}
                            fulfillmentType={table ? undefined : fulfillmentType}
                            onFulfillmentChange={setFulfillmentType}
                            packagingFee={table ? 0 : packagingFee}
                            packagingWaived={packagingWaived}
                            onPackagingWaivedChange={setPackagingWaived}
                            phoneValid={phoneValid}
                            error={error}
                            priceChange={priceChange}
                            isSubmitting={checkingDiscounts}
                            onNameChange={setCustomerName}
                            onPhoneChange={(value) => {
                                setCustomerPhone(value)
                                setLoyaltyRewardId(null)
                            }}
                            loyaltySlot={
                                <NewOrderLoyaltyReward
                                    phone={customerPhone.trim()}
                                    rewardId={loyaltyRewardId}
                                    onChange={setLoyaltyRewardId}
                                />
                            }
                            onNotesChange={setNotes}
                            onBack={() => setStep(1)}
                            onSubmit={() => void createOrder()}
                            autoFocusName={!isSmall}
                            onCancelPriceChange={() => setPriceChange(null)}
                            onContinueAfterPriceChange={() => void createOrder(true)}
                        />
                    )}
                    {customizing && (
                        <ProductCustomizeDialog
                            key={`${customizing.id}:${editingLine?.key ?? 'new'}`}
                            product={customizing}
                            editing={editingLine !== null}
                            initialSelections={editingLine?.selections}
                            initialRemovedIngredients={editingLine?.removedIngredients}
                            initialQuantity={editingLine?.quantity}
                            onClose={closeCustomize}
                            onAdd={(selections, details) => {
                                if (editingLine) {
                                    cart.edit(editingLine.key, selections, details)
                                    closeCustomize()
                                } else addProduct(customizing, selections, details)
                            }}
                            recipe={recipe}
                            withQuantity
                        />
                    )}
                </section>
            </div>
        </MobilePortal>
    )
}

function RestaurantCatalogSkeleton() {
    return (
        <div
            className="space-y-5"
            role="status"
            aria-label="Cargando catálogo"
            data-testid="restaurant-catalog-skeleton"
        >
            <span className="sr-only">Cargando catálogo…</span>
            <div className="flex gap-2 overflow-hidden" aria-hidden="true">
                {[1, 2, 3].map((item) => (
                    <span
                        key={item}
                        className="h-10 w-28 shrink-0 animate-pulse rounded-xl bg-[#E8EEF8]"
                    />
                ))}
            </div>
            <div
                className="flex gap-2 overflow-hidden rounded-xl border border-[#DCE5F3] bg-white p-1"
                aria-hidden="true"
            >
                {[1, 2, 3, 4].map((item) => (
                    <span
                        key={item}
                        className="h-10 w-24 shrink-0 animate-pulse rounded-lg bg-[#EEF3FF]"
                    />
                ))}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:hidden" aria-hidden="true">
                {[1, 2, 3, 4, 5, 6].map((item) => (
                    <div
                        key={item}
                        className="flex gap-2 rounded-2xl border border-[#E3EAF6] bg-white p-2"
                    >
                        <div className="size-14 shrink-0 animate-pulse rounded-xl bg-[#EEF3FF]" />
                        <div className="flex-1 space-y-2 py-1">
                            <div className="h-3 w-4/5 animate-pulse rounded bg-[#E8EEF8]" />
                            <div className="h-4 w-3/5 animate-pulse rounded bg-[#E8EEF8]" />
                        </div>
                    </div>
                ))}
            </div>
            <section className="hidden sm:block" aria-hidden="true">
                <div className="mb-3 h-7 w-44 animate-pulse rounded-lg bg-[#E8EEF8]" />
                <div className={NEW_ORDER_PRODUCT_GRID}>
                    {[1, 2, 3, 4, 5].map((item) => (
                        <div
                            key={item}
                            className="rounded-2xl border border-[#E3EAF4] bg-white p-2.5"
                        >
                            <div className="aspect-[4/3] animate-pulse rounded-xl bg-[#EEF3FF]" />
                            <div className="space-y-2 px-1.5 pb-1 pt-3">
                                <div className="h-5 w-3/5 animate-pulse rounded-md bg-[#E8EEF8]" />
                                <div className="h-4 w-11/12 animate-pulse rounded-md bg-[#F0F3F8]" />
                                <div className="!mt-4 h-11 animate-pulse rounded-xl bg-[#EEF3FF]" />
                            </div>
                        </div>
                    ))}
                </div>
            </section>
        </div>
    )
}

function EmptyCatalogState({
    icon: Icon,
    title,
    description,
    compact = false,
}: {
    icon: LucideIcon
    title: string
    description: string
    compact?: boolean
}) {
    return (
        <div
            className={`relative overflow-hidden rounded-2xl border border-[#DCE5F3] bg-[#F8FAFE] text-center ${compact ? 'px-4 py-8' : 'px-6 py-12'}`}
            role="status"
        >
            <span className="pointer-events-none absolute left-1/2 top-0 h-1 w-24 -translate-x-1/2 rounded-b-full bg-[#1D5BFF]" />
            <span
                className={`mx-auto grid place-items-center rounded-2xl bg-[#E5EEFF] text-[#1D5BFF] shadow-[0_8px_20px_rgb(29_91_255_/_0.12)] ${compact ? 'size-12' : 'size-14'}`}
            >
                <Icon className={compact ? 'size-5' : 'size-6'} aria-hidden="true" />
            </span>
            <h4 className="mt-4 font-display text-lg font-bold tracking-[-.02em] text-[#12234A]">
                {title}
            </h4>
            <p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-[#65738A]">{description}</p>
        </div>
    )
}

function originalUnitPrice(line: CartLine) {
    const original = line.product.priceOriginal ?? line.product.price_original ?? line.product.price
    const final = line.product.priceFinal ?? line.product.price_final ?? line.product.price
    return line.unitPrice + Math.max(0, original - final)
}

function CartSummary({
    cart,
    onEditLine,
    onChangeQuantity,
    onContinue,
}: {
    cart: ReturnType<typeof useOrderCart>
    onEditLine: (line: CartLine) => void
    onChangeQuantity: (key: string, delta: number) => void
    onContinue: () => void
}) {
    return (
        // En lg llena su columna: la lista crece y el total con «Continuar» queda abajo.
        <aside className="border-t border-[#DCE5F3] bg-white p-5 sm:p-7 lg:flex lg:min-h-0 lg:flex-col lg:border-l lg:border-t-0">
            <div className="flex items-center gap-2">
                <span data-cart-target className="inline-flex">
                    <ShoppingBag className="size-4 text-[#2451C5]" />
                </span>
                <h3 className="font-display text-xl text-[#12234A]">Tu orden</h3>
            </div>
            <p className="mt-1 text-sm text-[#65738A]">
                {cart.totalItems} {cart.totalItems === 1 ? 'producto' : 'productos'}
            </p>
            <div className="mt-5 max-h-[50vh] space-y-3 overflow-y-auto lg:max-h-none lg:min-h-0 lg:flex-1">
                {cart.lines.length === 0 ? (
                    <p className="rounded-xl bg-[#F8FAFE] p-4 text-sm text-[#65738A]">
                        Agrega productos para comenzar.
                    </p>
                ) : (
                    cart.lines.map((line) => (
                        <div key={line.key}>
                            <div className="flex items-start gap-2">
                                <button
                                    type="button"
                                    data-cy="cart-edit-line"
                                    onClick={() => onEditLine(line)}
                                    aria-label={`Editar ${line.product.name}`}
                                    className="-m-1 min-w-0 flex-1 rounded-lg p-1 text-left transition hover:bg-[#F8FAFE]"
                                >
                                    <span className="block text-sm font-bold text-[#243556]">
                                        {line.product.name}
                                    </span>
                                    {line.selections.length > 0 && (
                                        <span className="mt-0.5 block text-xs text-[#65738A]">
                                            {line.selections
                                                .map((selection) => selection.name)
                                                .join(', ')}
                                        </span>
                                    )}
                                    {line.removedIngredients?.length ? (
                                        <span className="mt-0.5 block text-xs font-semibold text-[#B42318]">
                                            {removedIngredientsLabel(line.removedIngredients)}
                                        </span>
                                    ) : null}
                                    <span className="mt-1 block text-xs font-semibold text-[#65738A]">
                                        {line.product.discount &&
                                            originalUnitPrice(line) > line.unitPrice && (
                                                <span className="mr-1 text-[#8996A9] line-through">
                                                    $
                                                    {originalUnitPrice(line).toLocaleString(
                                                        'es-MX',
                                                        {
                                                            minimumFractionDigits: 2,
                                                        },
                                                    )}
                                                </span>
                                            )}
                                        <span
                                            className={
                                                line.product.discount ? 'text-[#16803D]' : undefined
                                            }
                                        >
                                            $
                                            {line.unitPrice.toLocaleString('es-MX', {
                                                minimumFractionDigits: 2,
                                            })}{' '}
                                            c/u
                                        </span>
                                        {line.product.discount && (
                                            <span className="ml-1 text-[11px] font-bold text-[#16803D]">
                                                {line.product.discount.label}
                                            </span>
                                        )}
                                    </span>
                                </button>
                                <QuantityStepper
                                    size="compact"
                                    preserveFocus
                                    value={line.quantity}
                                    onDecrement={() => onChangeQuantity(line.key, -1)}
                                    onIncrement={() => onChangeQuantity(line.key, 1)}
                                    decrementLabel={`Quitar una unidad de ${line.product.name}`}
                                    incrementLabel={`Agregar una unidad de ${line.product.name}`}
                                />
                                <button
                                    type="button"
                                    data-cy="cart-remove-line"
                                    onClick={() => cart.remove(line.key)}
                                    aria-label={`Eliminar ${line.product.name} de la orden`}
                                    className="grid size-8 shrink-0 place-items-center rounded-lg text-[#8996A9] transition hover:bg-[#FFF0EF] hover:text-[#B42318] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#B42318]/15"
                                >
                                    <Trash2 className="size-4" aria-hidden="true" />
                                </button>
                            </div>
                            <CartLineActions
                                line={line}
                                onEdit={() => onEditLine(line)}
                                onNoteChange={(note) =>
                                    cart.edit(line.key, line.selections, { note })
                                }
                            />
                        </div>
                    ))
                )}
            </div>
            <div className="mt-6 shrink-0 border-t border-[#E8EEF6] pt-4">
                <div className="flex items-center justify-between">
                    <span className="text-sm text-[#65738A]">Total estimado</span>
                    <strong className="font-display text-xl text-[#12234A]">
                        ${cart.total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                    </strong>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#8996A9]">
                    El total final lo confirma el backend al crear la orden.
                </p>
                <button
                    type="button"
                    disabled={cart.lines.length === 0}
                    onClick={onContinue}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#2451C5] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-45"
                >
                    Continuar
                    <EnterHint />
                </button>
            </div>
        </aside>
    )
}

export function CustomerStep({
    customerName,
    customerPhone,
    notes,
    fulfillmentType,
    onFulfillmentChange,
    phoneValid,
    error,
    priceChange,
    isSubmitting,
    onNameChange,
    onPhoneChange,
    onNotesChange,
    onBack,
    onSubmit,
    onCancelPriceChange,
    onContinueAfterPriceChange,
    loyaltySlot,
    autoFocusName = false,
    packagingFee = 0,
    packagingWaived = false,
    onPackagingWaivedChange,
}: {
    customerName: string
    customerPhone: string
    notes: string
    /** Modalidad del pedido. Sin valor (pedido de mesa) no se muestra el selector. */
    fulfillmentType?: RestaurantFulfillmentType
    onFulfillmentChange?: (value: RestaurantFulfillmentType) => void
    phoneValid: boolean
    error: string | null
    priceChange: { expectedSubtotal: number; currentSubtotal: number; difference: number } | null
    isSubmitting: boolean
    onNameChange: (value: string) => void
    onPhoneChange: (value: string) => void
    onNotesChange: (value: string) => void
    onBack: () => void
    onSubmit: () => void
    onCancelPriceChange: () => void
    onContinueAfterPriceChange: () => void
    /** "Aplicar premio" de la tarjeta de lealtad (si el cliente tiene uno). */
    loyaltySlot?: ReactNode
    /** Con teclado: el nombre recibe el foco; Enter crea el pedido. */
    autoFocusName?: boolean
    /** Desechables que se cobrarían si es para llevar (0 = el menú no cobra). */
    packagingFee?: number
    packagingWaived?: boolean
    onPackagingWaivedChange?: (waived: boolean) => void
}) {
    const normalizedName = customerName.trim()
    const normalizedNotes = notes.trim()
    const nameFormatValid =
        normalizedName === '' || /^[\p{L}\p{M}0-9 .,'’-]+$/u.test(normalizedName)
    const nameValid = normalizedName.length <= CUSTOMER_NAME_MAX_LENGTH && nameFormatValid
    const notesValid = normalizedNotes.length <= CUSTOMER_NOTES_MAX_LENGTH
    const formValid = phoneValid && nameValid && notesValid

    const [nameFocused, setNameFocused] = useState(false)
    const [pickedName, setPickedName] = useState<string | null>(null)
    const [debouncedTerm, setDebouncedTerm] = useState('')
    useEffect(() => {
        const timer = window.setTimeout(() => setDebouncedTerm(normalizedName), 350)
        return () => window.clearTimeout(timer)
    }, [normalizedName])
    const searchEnabled =
        nameFocused &&
        nameFormatValid &&
        normalizedName !== pickedName &&
        debouncedTerm.length >= 2 &&
        debouncedTerm === normalizedName
    const suggestions = useCustomers(
        { page: 1, limit: 5, search: debouncedTerm },
        { enabled: searchEnabled },
    )
    const typing = nameFocused && normalizedName !== pickedName && normalizedName.length >= 2
    const waiting = typing && (debouncedTerm !== normalizedName || suggestions.isLoading)
    const found = suggestions.data?.customers ?? []
    const showError = searchEnabled && suggestions.isError
    const showResults = searchEnabled && !suggestions.isError && found.length > 0
    const showDropdown = waiting || showError || showResults

    const canSubmit = !isSubmitting && formValid && !priceChange
    const formRef = useRef<HTMLFormElement>(null)
    // Enter con el foco fuera de los campos (p. ej. recién llegado desde los productos) también
    // crea el pedido. En los campos lo hace el propio formulario.
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!isPlainEnter(event) || isInteractiveTarget(event.target)) return
            event.preventDefault()
            formRef.current?.requestSubmit()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
    }, [])

    return (
        <form
            ref={formRef}
            noValidate
            onSubmit={(event) => {
                event.preventDefault()
                // Igual que el botón: con un cambio de precio pendiente hay que elegir a mano.
                if (canSubmit) onSubmit()
            }}
            onKeyDown={(event) => {
                // Mantener Enter presionado no crea pedidos de más.
                if (event.key === 'Enter' && event.repeat) event.preventDefault()
            }}
            className="flex min-h-0 flex-1 flex-col"
        >
            <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-10">
                <div className="mx-auto max-w-2xl">
                    <button
                        type="button"
                        onClick={onBack}
                        className="inline-flex items-center gap-2 text-sm font-bold text-[#2451C5]"
                    >
                        <ArrowLeft className="size-4" /> Volver a productos
                    </button>
                    {fulfillmentType && onFulfillmentChange && (
                        <fieldset className="mt-7" data-cy="new-order-fulfillment">
                            <legend className="font-display text-2xl text-[#12234A]">
                                ¿Cómo lo recibe?
                            </legend>
                            <div className="mt-3 grid grid-cols-2 gap-3">
                                <FulfillmentChoice
                                    active={fulfillmentType === 'DINE_IN'}
                                    onClick={() => onFulfillmentChange('DINE_IN')}
                                    icon={<Utensils className="size-4" />}
                                    title="Comer aquí"
                                    description="Consumo en el local"
                                    testId="new-order-dine-in"
                                />
                                <FulfillmentChoice
                                    active={fulfillmentType === 'PICKUP'}
                                    onClick={() => onFulfillmentChange('PICKUP')}
                                    icon={<ShoppingBag className="size-4" />}
                                    title="Para llevar"
                                    description={
                                        packagingFee > 0
                                            ? `El cliente lo recoge · +$${formatPackagingMoney(packagingFee)} desechables`
                                            : 'El cliente lo recoge'
                                    }
                                    testId="new-order-pickup"
                                />
                            </div>
                            <PackagingLine
                                show={fulfillmentType === 'PICKUP' && packagingFee > 0}
                                fee={packagingFee}
                                waived={packagingWaived}
                                onWaivedChange={onPackagingWaivedChange}
                            />
                        </fieldset>
                    )}
                    <div className="mt-7 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                        <h3 className="font-display text-2xl text-[#12234A]">Datos del cliente</h3>
                        <p className="text-xs font-semibold text-[#8996A9]">Todos son opcionales.</p>
                    </div>
                    <div className="mt-4 space-y-4">
                        <div>
                            <FieldLabel
                                htmlFor="restaurant-order-name"
                                hintId="restaurant-order-name-hint"
                                hint="Para identificar la orden"
                            >
                                Nombre
                            </FieldLabel>
                            <div className="relative">
                                <input
                                    id="restaurant-order-name"
                                    aria-describedby="restaurant-order-name-hint"
                                    value={customerName}
                                    onChange={(event) => {
                                        setPickedName(null)
                                        onNameChange(event.target.value)
                                    }}
                                    onFocus={() => setNameFocused(true)}
                                    autoFocus={autoFocusName}
                                    onBlur={() => setNameFocused(false)}
                                    onKeyDown={(event) => {
                                        // Escape aquí solo cierra las sugerencias, no el panel.
                                        if (event.key === 'Escape' && (typing || showResults || showError)) {
                                            event.preventDefault()
                                            setNameFocused(false)
                                        }
                                    }}
                                    placeholder="Ej. Jorge Pérez"
                                    maxLength={CUSTOMER_NAME_MAX_LENGTH}
                                    aria-invalid={!nameValid}
                                    role="combobox"
                                    aria-expanded={showDropdown}
                                    aria-controls="customer-suggestions"
                                    autoComplete="off"
                                    className="mt-2 w-full rounded-xl border border-[#D7E1EF] bg-white px-3.5 py-3 font-normal text-[#12234A] outline-none focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10"
                                />
                                {showDropdown && (
                                    <div
                                        id="customer-suggestions"
                                        className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-xl border border-[#D7E1EF] bg-white py-1 shadow-md"
                                    >
                                        {waiting ? (
                                            <div
                                                aria-label="Buscando clientes"
                                                className="space-y-1 px-3.5 py-2"
                                            >
                                                {[0, 1, 2].map((i) => (
                                                    <div
                                                        key={i}
                                                        className="h-8 animate-pulse rounded-lg bg-[#EEF2F9]"
                                                    />
                                                ))}
                                            </div>
                                        ) : showError ? (
                                            <p
                                                role="alert"
                                                className="px-3.5 py-2.5 text-sm font-normal text-[#B42318]"
                                            >
                                                No se pudo buscar clientes. Puedes seguir
                                                escribiendo el nombre.
                                            </p>
                                        ) : (
                                            <ul>
                                                {found.map((customer) => (
                                                    <li key={customer.id}>
                                                        <button
                                                            type="button"
                                                            onMouseDown={(event) =>
                                                                event.preventDefault()
                                                            }
                                                            onClick={() => {
                                                                setPickedName(customer.name.trim())
                                                                onNameChange(customer.name)
                                                                onPhoneChange(
                                                                    sanitizePhoneInput(
                                                                        customer.phone ?? '',
                                                                    ),
                                                                )
                                                                setNameFocused(false)
                                                            }}
                                                            className="block w-full truncate px-3.5 py-2.5 text-left text-sm font-semibold text-[#12234A] hover:bg-[#F1F5FC] focus-visible:bg-[#F1F5FC] focus-visible:outline-none"
                                                        >
                                                            {customer.name}
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                )}
                            </div>
                            {!nameValid && (
                                <span className="mt-1.5 block text-xs font-normal text-[#B42318]">
                                    {normalizedName.length > CUSTOMER_NAME_MAX_LENGTH
                                        ? `El nombre no puede superar ${CUSTOMER_NAME_MAX_LENGTH} caracteres.`
                                        : 'Usa solo letras, números, espacios, guiones o apóstrofes.'}
                                </span>
                            )}
                        </div>
                        <div>
                            <FieldLabel
                                htmlFor="restaurant-order-phone"
                                hintId="restaurant-order-phone-hint"
                                hint="Para contactarlo si hace falta"
                            >
                                Teléfono
                            </FieldLabel>
                            <input
                                id="restaurant-order-phone"
                                aria-describedby="restaurant-order-phone-hint"
                                value={customerPhone}
                                onChange={(event) =>
                                    onPhoneChange(sanitizePhoneInput(event.target.value))
                                }
                                placeholder="Ej. 6681234567"
                                type="tel"
                                maxLength={PHONE_DIGITS}
                                aria-invalid={Boolean(customerPhone) && !phoneValid}
                                inputMode="numeric"
                                pattern="[0-9]*"
                                autoComplete="tel-national"
                                className="mt-2 w-full rounded-xl border border-[#D7E1EF] bg-white px-3.5 py-3 font-normal text-[#12234A] outline-none focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10"
                            />
                            {customerPhone && !phoneValid && (
                                <span className="mt-1.5 block text-xs font-normal text-[#B42318]">
                                    {phoneLengthHint(customerPhone)}
                                </span>
                            )}
                        </div>
                        {loyaltySlot}
                        <div>
                            <FieldLabel
                                htmlFor="restaurant-order-notes"
                                hintId="restaurant-order-notes-hint"
                                hint="Indicaciones para el equipo"
                            >
                                Notas
                            </FieldLabel>
                            <textarea
                                id="restaurant-order-notes"
                                value={notes}
                                onChange={(event) => onNotesChange(event.target.value)}
                                onKeyDown={(event) => {
                                    // En las notas Enter también crea el pedido; Shift+Enter
                                    // agrega una línea.
                                    if (
                                        event.key !== 'Enter' ||
                                        event.shiftKey ||
                                        event.nativeEvent.isComposing
                                    )
                                        return
                                    event.preventDefault()
                                    if (!event.repeat) formRef.current?.requestSubmit()
                                }}
                                placeholder="Ej. Sin cebolla"
                                maxLength={CUSTOMER_NOTES_MAX_LENGTH}
                                aria-invalid={!notesValid}
                                aria-describedby="restaurant-order-notes-hint restaurant-order-notes-counter"
                                rows={3}
                                className="mt-2 w-full resize-none rounded-xl border border-[#D7E1EF] bg-white px-3.5 py-3 font-normal text-[#12234A] outline-none focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10"
                            />
                            <span
                                id="restaurant-order-notes-counter"
                                className={`mt-1 flex items-center justify-between text-[11px] font-normal ${notes.length >= CUSTOMER_NOTES_MAX_LENGTH - 20 ? 'text-[#B42318]' : 'text-[#8996A9]'}`}
                            >
                                <span>
                                    Máximo {CUSTOMER_NOTES_MAX_LENGTH} caracteres
                                    <span className="hidden sm:inline">
                                        {' '}
                                        · Shift+Enter: nueva línea
                                    </span>
                                </span>
                                <span className="font-semibold">
                                    {notes.length}/{CUSTOMER_NOTES_MAX_LENGTH}
                                </span>
                            </span>
                        </div>
                    </div>
                    {error && (
                        <p
                            role="alert"
                            className="mt-5 rounded-xl border border-[#F3C2BD] bg-[#FFF8F7] p-3 text-sm text-[#B42318]"
                        >
                            {error}
                        </p>
                    )}
                    {priceChange && (
                        <div
                            className="mt-5 rounded-xl border border-[#F1C46A] bg-[#FFF9E8] px-3 py-3"
                            data-testid="restaurant-price-change-warning"
                        >
                            <p className="text-sm font-bold text-[#8A5A00]">
                                El descuento cambió mientras preparabas la orden
                            </p>
                            <p className="mt-1 text-xs leading-5 text-[#8A5A00]">
                                El subtotal ahora es $
                                {priceChange.currentSubtotal.toLocaleString('es-MX', {
                                    minimumFractionDigits: 2,
                                })}{' '}
                                ({priceChange.difference > 0 ? 'subió' : 'bajó'} $
                                {Math.abs(priceChange.difference).toLocaleString('es-MX', {
                                    minimumFractionDigits: 2,
                                })}
                                ). El descuento ya no está disponible con el precio anterior.
                            </p>
                            <div className="mt-3 flex gap-2">
                                <button
                                    type="button"
                                    onClick={onCancelPriceChange}
                                    className="min-h-9 flex-1 rounded-lg border border-[#D7B35A] px-2 text-xs font-bold text-[#8A5A00]"
                                >
                                    Cancelar
                                </button>
                                <button
                                    type="button"
                                    onClick={onContinueAfterPriceChange}
                                    className="min-h-9 flex-1 rounded-lg bg-[#B77900] px-2 text-xs font-bold text-white"
                                >
                                    Continuar con precio actualizado
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
            <div className="shrink-0 border-t border-[#E8EEF6] bg-white px-5 py-3 sm:px-10">
                <div className="mx-auto flex max-w-2xl flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                    <button
                        type="button"
                        onClick={onBack}
                        disabled={isSubmitting}
                        className="rounded-xl border border-[#D7E1EF] bg-white px-5 py-3 text-sm font-bold text-[#243556]"
                    >
                        Volver
                    </button>
                    <button
                        type="submit"
                        disabled={!canSubmit}
                        className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2451C5] px-5 py-3 text-sm font-bold text-white hover:bg-[#1E40AF] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                        {isSubmitting && <LoaderCircle className="size-4 animate-spin" />}
                        {isSubmitting ? 'Creando orden…' : 'Crear orden'}
                        {!isSubmitting && <EnterHint />}
                    </button>
                </div>
            </div>
        </form>
    )
}

/** Indica en pantallas con teclado que Enter hace lo mismo que el botón. */
function EnterHint() {
    return (
        <kbd className="hidden rounded-md border border-white/30 bg-white/15 px-1.5 py-0.5 font-sans text-[10px] font-extrabold uppercase tracking-[.06em] sm:inline">
            Enter
        </kbd>
    )
}

/** Etiqueta de un dato del cliente con, a la derecha, para qué se usa. */
function FieldLabel({
    htmlFor,
    hintId,
    hint,
    children,
}: {
    htmlFor: string
    hintId: string
    hint: string
    children: ReactNode
}) {
    return (
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <label htmlFor={htmlFor} className="text-sm font-bold text-[#243556]">
                {children}
            </label>
            <span id={hintId} className="text-xs text-[#8996A9]">
                {hint}
            </span>
        </div>
    )
}

function FulfillmentChoice({
    active,
    onClick,
    icon,
    title,
    description,
    testId,
}: {
    active: boolean
    onClick: () => void
    icon: ReactNode
    title: string
    description: string
    testId: string
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={active}
            data-testid={testId}
            className={`flex min-h-[72px] items-start gap-3 rounded-xl border p-3 text-left transition ${
                active
                    ? 'border-[#2451C5] bg-[#EEF3FF] text-[#12234A] ring-2 ring-[#2451C5]/10'
                    : 'border-[#E0E8F4] bg-white text-[#53647D] hover:border-[#B9CDFD]'
            }`}
        >
            <span
                className={`grid size-9 shrink-0 place-items-center rounded-lg ${
                    active ? 'bg-[#2451C5] text-white' : 'bg-[#F1F5FA] text-[#71819A]'
                }`}
            >
                {icon}
            </span>
            <span>
                <span className="block text-sm font-bold">{title}</span>
                <span className="mt-1 block text-xs font-normal text-[#71819A]">{description}</span>
            </span>
        </button>
    )
}
