'use client'

import { QtyNumber } from '@/app/components/ui/QtyNumber'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
    AlertCircle,
    ArrowLeft,
    FolderOpen,
    History,
    LoaderCircle,
    Minus,
    PackageOpen,
    Plus,
    ShoppingBag,
    Utensils,
    X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import type {
    PublicCatalog,
    PublicDiscountPrice,
    PublicMenu,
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
import { isValidPhone, sanitizePhoneInput } from '@/src/lib/validation/phone'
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
import { useIsSmallScreen } from './useIsSmallScreen'
import { MobilePortal } from './MobilePortal'
import type { Order, RestaurantFulfillmentType } from '@/src/lib/api/order-types'
import { getMenus } from '@/app/(protected)/create-menu/features/category-management/menuApi'
import { getProductsPaged } from '@/app/(protected)/create-menu/features/product-management/productApi'
import type { MenuProduct } from '@/app/(protected)/create-menu/features/category-management/menu.types'
import type { Product } from '@/app/(protected)/create-menu/features/product-management/product.types'
import { apiClient } from '@/src/lib/api/client'
import { useRecipe } from '@/app/(protected)/dashboard/inventory/useInventory'
import { formatQuantity } from '@/app/(protected)/dashboard/inventory/inventoryFormat'
import { RECIPE_PREFETCH_STALE_MS, useVisibleRecipePrefetch } from './useVisibleRecipePrefetch'

const CUSTOMER_NAME_MAX_LENGTH = 80
const CUSTOMER_NOTES_MAX_LENGTH = 200
/** Revisar descuentos no puede dejar colgado "Crear orden" (p. ej. sin conexión). */
const DISCOUNT_CHECK_TIMEOUT_MS = 4_000
/** El borrador se guarda poco después de cada cambio. */
const DRAFT_SAVE_DELAY_MS = 300

type RestaurantDiscount = {
    id: string
    name: string
    type: 'PERCENT' | 'FIXED'
    value: number
    scope: 'MENU' | 'PRODUCTS' | 'CATEGORIES'
    status: string
    startsAt?: string
    endsAt: string
    createdAt?: string
    product_ids?: string[]
    category_ids?: string[]
    menu_ids?: string[]
}

function discountForProduct(
    product: { id: string; categoryId: string; price: number },
    menuId: string,
    discounts: RestaurantDiscount[],
) {
    const now = Date.now()
    const candidates = discounts.filter((discount) => {
        if (discount.status !== 'ACTIVE') return false
        if (discount.startsAt && new Date(discount.startsAt).getTime() > now) return false
        if (new Date(discount.endsAt).getTime() <= now) return false
        if (discount.scope === 'PRODUCTS')
            return discount.product_ids?.includes(product.id) ?? false
        if (discount.scope === 'CATEGORIES')
            return discount.category_ids?.includes(product.categoryId) ?? false
        return discount.menu_ids?.includes(menuId) ?? false
    })
    return (
        candidates.sort(
            (a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime(),
        )[0] ?? null
    )
}

function priceWithRestaurantDiscount(price: number, discount: RestaurantDiscount | null) {
    if (!discount) return price
    if (discount.type === 'PERCENT') return Math.round(price * (100 - discount.value)) / 100
    return Math.max(0, Math.round((price - discount.value) * 100) / 100)
}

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
    const catalog = useQuery<PublicCatalog>({
        queryKey: ['restaurant-order-catalog', businessId],
        queryFn: async () => {
            if (!businessId) throw new Error('No encontramos el negocio del usuario.')
            const [menus, productsResponse, discountsResponse] = await Promise.all([
                getMenus(),
                getProductsPaged(businessId, {
                    page: 1,
                    limit: 100,
                    sortBy: 'sortOrder',
                    sortOrder: 'asc',
                }),
                apiClient
                    .get<{ discounts: RestaurantDiscount[] }>(`/businesses/${businessId}/discounts`)
                    .catch(() => ({ data: { discounts: [] } })),
            ])
            const products = productsResponse.products
            const discounts = discountsResponse.data.discounts
            const productsById = new Map(products.map((product) => [product.id, product]))
            const normalizedMenus: PublicMenu[] = menus.map((menu) => ({
                id: menu.id,
                businessId,
                name: menu.name,
                description: menu.description,
                isActive: menu.isActive,
                categories: menu.categories.map((category) => ({
                    id: category.id,
                    businessId,
                    menuId: menu.id,
                    name: category.name,
                    description: category.description,
                    sortOrder: category.sortOrder,
                    isActive: category.isActive,
                    products: (category.products.length > 0
                        ? category.products
                        : products
                              .filter((product) => product.categoryId === category.id)
                              .map((product) => ({
                                  id: product.id,
                                  categoryId: product.categoryId,
                                  name: product.name,
                                  price: product.price,
                                  type: product.type,
                                  includedProducts: undefined,
                                  comboOptionGroups: undefined,
                              }))
                    ).map((menuProduct) => {
                        const product = productsById.get(menuProduct.id)
                        const comboProduct = product as
                            | (Product &
                                  Pick<MenuProduct, 'includedProducts' | 'comboOptionGroups'>)
                            | undefined
                        const basePrice = Number(product?.price ?? menuProduct.price ?? 0)
                        const discount = discountForProduct(
                            {
                                id: menuProduct.id,
                                categoryId:
                                    product?.categoryId ?? menuProduct.categoryId ?? category.id,
                                price: basePrice,
                            },
                            menu.id,
                            discounts,
                        )
                        const finalPrice = priceWithRestaurantDiscount(basePrice, discount)
                        return {
                            id: menuProduct.id,
                            businessId,
                            categoryId:
                                product?.categoryId ?? menuProduct.categoryId ?? category.id,
                            name: product?.name ?? menuProduct.name,
                            description: product?.description ?? null,
                            price: finalPrice,
                            priceOriginal: basePrice,
                            priceFinal: finalPrice,
                            price_original: basePrice,
                            price_final: finalPrice,
                            discount: discount
                                ? {
                                      id: discount.id,
                                      name: discount.name,
                                      type: discount.type,
                                      value: discount.value,
                                      label:
                                          discount.type === 'PERCENT'
                                              ? `-${discount.value}%`
                                              : `-$${discount.value.toFixed(2)}`,
                                      endsAt: discount.endsAt,
                                  }
                                : null,
                            imageUrl: product?.imageUrl ?? null,
                            sortOrder: product?.sortOrder ?? 0,
                            isAvailable: product?.isAvailable ?? product?.active !== false,
                            type: product?.type ?? menuProduct.type,
                            includedProducts:
                                comboProduct?.includedProducts ?? menuProduct.includedProducts,
                            comboOptionGroups:
                                comboProduct?.comboOptionGroups ?? menuProduct.comboOptionGroups,
                            optionGroups: (product?.optionGroups ??
                                []) as PublicProduct['optionGroups'],
                        }
                    }),
                })),
            }))
            return {
                business: {
                    id: businessId,
                    name: 'Tu negocio',
                    slug: '',
                    description: null,
                    logoUrl: null,
                    logoBlurUrl: null,
                    coverUrl: null,
                    coverBlurUrl: null,
                    ubication: null,
                    ubicationMaps: null,
                    businessSchedule: null,
                },
                menus: normalizedMenus,
            } satisfies PublicCatalog
        },
        enabled: enabled && Boolean(businessId),
        staleTime: 0,
        refetchOnMount: 'always',
    })
    return {
        ...catalog,
        isLoading: catalog.isLoading,
        error: catalog.error,
    }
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
    const isSmall = useIsSmallScreen()
    const userId = useAuthStore((state) => state.user?.id)
    const businessId = useAuthStore((state) => state.user?.businessId)
    // Al corregir una orden rechazada no se usa (ni se pisa) el borrador de la captura normal.
    const draftKey = initialDraft ? null : orderDraftKey(userId, businessId, table?.id)
    // Lo que se estaba capturando antes de cerrar el panel o recargar la página.
    const [restoredDraft, setRestoredDraft] = useState<OrderDraft | null>(() =>
        initialDraft ? null : loadOrderDraft(draftKey),
    )
    const startingDraft = initialDraft ?? restoredDraft
    const cart = useOrderCart(startingDraft?.lines)
    const enqueueOrder = useEnqueueRestaurantOrder()
    const [checkingDiscounts, setCheckingDiscounts] = useState(false)
    const [step, setStep] = useState<1 | 2>(1)
    const [menuId, setMenuId] = useState('')
    const [activeCategory, setActiveCategory] = useState('')
    const [customizing, setCustomizing] = useState<PublicProduct | null>(null)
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
        ingredients: customizingRecipe.data?.map((line) => ({
            ingredientId: line.ingredientId,
            name: line.ingredientName,
            quantityLabel: formatQuantity(line.quantity, line.unit),
        })),
        isLoading: customizingRecipe.isLoading,
        isError: customizingRecipe.isError,
        onRetry: () => void customizingRecipe.refetch(),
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
        setLoyaltyRewardId(null)
        setError(null)
        setPriceChange(null)
        setCustomizing(null)
    }

    // Borrador autoguardado: cerrar el panel por accidente o recargar no pierde la captura.
    const draft: OrderDraft = {
        lines: cart.lines,
        customerName,
        customerPhone,
        notes,
        fulfillmentType,
        loyaltyRewardId,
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
        setCustomizing(null)
    }

    // Evita crear dos pedidos si se pulsa dos veces mientras se verifican los descuentos.
    const creatingRef = useRef(false)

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
            setError('No encontramos el negocio de tu cuenta. Recarga la página; tu orden sigue aquí.')
            return
        }
        // Sin conexión no se puede revisar: el servidor recalcula los precios de todos modos.
        const canCheckDiscounts = typeof navigator === 'undefined' || navigator.onLine !== false
        if (
            !skipPriceValidation &&
            canCheckDiscounts &&
            cart.lines.some((line) => line.product.discount)
        ) {
            setCheckingDiscounts(true)
            try {
                const refreshedCatalog = await withTimeout(
                    catalog.refetch(),
                    DISCOUNT_CHECK_TIMEOUT_MS,
                )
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
            total: cart.total,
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
                options: line.selections.map((selection) => ({
                    id: selection.id,
                    name: selection.name,
                    price: selection.price,
                })),
                ...(line.removedIngredients?.length
                    ? { removedIngredients: line.removedIngredients }
                    : {}),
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
        <MobilePortal>
            <div
                className={
                    isSmall
                        ? 'fixed inset-0 z-[110] flex bg-[#F8FAFE]'
                        : 'fixed inset-0 z-[60] flex items-end justify-center bg-[#10224A]/35 p-0 pb-[var(--mobile-nav-h)] backdrop-blur-[2px] sm:items-center sm:p-5 sm:pb-[calc(var(--mobile-nav-h)+1.25rem)]'
                }
                role="presentation"
                onMouseDown={(event) => {
                    if (event.target === event.currentTarget) close()
                }}
            >
                <section
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="new-restaurant-order-title"
                    className={
                        isSmall
                            ? 'flex h-dvh w-full flex-col overflow-hidden bg-[#F8FAFE]'
                            : 'flex max-h-[calc(94svh-var(--mobile-nav-h))] w-full flex-col overflow-hidden rounded-t-[24px] border border-[#DCE5F3] bg-[#F8FAFE] shadow-[0_24px_80px_-32px_rgba(19,49,117,.45)] sm:max-w-6xl sm:rounded-[24px]'
                    }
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
                        </div>
                        <button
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
                            <History className="size-4 shrink-0 text-[#2451C5]" aria-hidden="true" />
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
                                    : 'grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px]'
                            }
                        >
                            <div
                                ref={catalogListRef}
                                className={`min-w-0 overflow-y-auto ${isSmall ? 'min-h-0 flex-1 space-y-3 p-3' : 'space-y-5 p-5 sm:p-7'}`}
                            >
                                {catalog.isLoading ? (
                                    <RestaurantCatalogSkeleton />
                                ) : catalog.isError ? (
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
                                    <>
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
                                                                className={
                                                                    isSmall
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
                                                                                : 'divide-y divide-[#E8EEF6]'
                                                                        }
                                                                    >
                                                                        {availableProducts.map(
                                                                            (product) => {
                                                                                const Card = isSmall
                                                                                    ? CompactProductCard
                                                                                    : ProductCard
                                                                                return (
                                                                                    <Card
                                                                                        key={
                                                                                            product.id
                                                                                        }
                                                                                        product={
                                                                                            product
                                                                                        }
                                                                                        onSelect={() =>
                                                                                            setCustomizing(
                                                                                                product,
                                                                                            )
                                                                                        }
                                                                                        // Siempre abre la personalización: receta, extras y cantidad.
                                                                                        onAdd={() =>
                                                                                            setCustomizing(
                                                                                                product,
                                                                                            )
                                                                                        }
                                                                                        alwaysCustomize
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
                                    </>
                                )}
                            </div>
                            {isSmall ? (
                                <MobileCartBar
                                    cart={cart}
                                    onContinue={() => cart.lines.length > 0 && setStep(2)}
                                />
                            ) : (
                                <CartSummary
                                    cart={cart}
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
                            key={customizing.id}
                            product={customizing}
                            onClose={() => setCustomizing(null)}
                            onAdd={(selections, details) =>
                                addProduct(customizing, selections, details)
                            }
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
            <section
                className="hidden rounded-2xl border border-[#DCE5F3] bg-white px-5 py-5 sm:block"
                aria-hidden="true"
            >
                <div className="mb-5 h-7 w-44 animate-pulse rounded-lg bg-[#E8EEF8]" />
                <div className="divide-y divide-[#E8EEF6]">
                    {[1, 2, 3].map((item) => (
                        <div key={item} className="flex gap-4 py-5 first:pt-0 last:pb-0">
                            <div className="size-24 shrink-0 animate-pulse rounded-xl bg-[#EEF3FF] sm:size-28" />
                            <div className="min-w-0 flex-1 space-y-3 py-1">
                                <div className="h-5 w-3/5 animate-pulse rounded-md bg-[#E8EEF8]" />
                                <div className="h-4 w-11/12 animate-pulse rounded-md bg-[#F0F3F8]" />
                                <div className="h-10 w-32 animate-pulse rounded-lg bg-[#EEF3FF] sm:h-8" />
                            </div>
                            <div className="h-6 w-20 shrink-0 animate-pulse rounded-md bg-[#E8EEF8]" />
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
    onChangeQuantity,
    onContinue,
}: {
    cart: ReturnType<typeof useOrderCart>
    onChangeQuantity: (key: string, delta: number) => void
    onContinue: () => void
}) {
    return (
        <aside className="border-t border-[#DCE5F3] bg-white p-5 sm:p-7 lg:border-l lg:border-t-0">
            <div className="flex items-center gap-2">
                <ShoppingBag className="size-4 text-[#2451C5]" />
                <h3 className="font-display text-xl text-[#12234A]">Tu orden</h3>
            </div>
            <p className="mt-1 text-sm text-[#65738A]">
                {cart.totalItems} {cart.totalItems === 1 ? 'producto' : 'productos'}
            </p>
            <div className="mt-5 max-h-[32vh] space-y-3 overflow-y-auto">
                {cart.lines.length === 0 ? (
                    <p className="rounded-xl bg-[#F8FAFE] p-4 text-sm text-[#65738A]">
                        Agrega productos para comenzar.
                    </p>
                ) : (
                    cart.lines.map((line) => (
                        <div key={line.key} className="flex gap-3">
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-bold text-[#243556]">
                                    {line.product.name}
                                </p>
                                {line.selections.length > 0 && (
                                    <p className="mt-0.5 text-xs text-[#65738A]">
                                        {line.selections
                                            .map((selection) => selection.name)
                                            .join(', ')}
                                    </p>
                                )}
                                {line.removedIngredients?.length ? (
                                    <p className="mt-0.5 text-xs font-semibold text-[#B42318]">
                                        {removedIngredientsLabel(line.removedIngredients)}
                                    </p>
                                ) : null}
                                <p className="mt-1 text-xs font-semibold text-[#65738A]">
                                    {line.product.discount &&
                                        originalUnitPrice(line) > line.unitPrice && (
                                            <span className="mr-1 text-[#8996A9] line-through">
                                                $
                                                {originalUnitPrice(line).toLocaleString('es-MX', {
                                                    minimumFractionDigits: 2,
                                                })}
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
                                </p>
                            </div>
                            <div className="flex h-8 items-center gap-1 rounded-lg border border-[#DCE5F3] px-1">
                                <button
                                    type="button"
                                    onClick={() => onChangeQuantity(line.key, -1)}
                                    // Con el mouse no se queda el foco: Enter sigue siendo "Continuar".
                                    onMouseDown={(event) => event.preventDefault()}
                                    aria-label={`Quitar una unidad de ${line.product.name}`}
                                    className="pedilo-squish grid size-6 place-items-center text-[#65738A]"
                                >
                                    <Minus className="size-3" />
                                </button>
                                <QtyNumber
                                    className="w-4 text-center text-xs font-bold text-[#12234A]"
                                    value={line.quantity}
                                />
                                <button
                                    type="button"
                                    onClick={() => onChangeQuantity(line.key, 1)}
                                    onMouseDown={(event) => event.preventDefault()}
                                    aria-label={`Agregar una unidad de ${line.product.name}`}
                                    className="pedilo-squish grid size-6 place-items-center text-[#2451C5]"
                                >
                                    <Plus className="size-3" />
                                </button>
                            </div>
                        </div>
                    ))
                )}
            </div>
            <div className="mt-6 border-t border-[#E8EEF6] pt-4">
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
                                    description="El cliente lo recoge"
                                    testId="new-order-pickup"
                                />
                            </div>
                        </fieldset>
                    )}
                    <h3 className="mt-7 font-display text-2xl text-[#12234A]">Datos del cliente</h3>
                    <div className="mt-3 rounded-xl border border-[#DCE5F3] bg-[#F8FAFE] px-4 py-3 text-sm leading-6 text-[#65738A]">
                        <p className="font-semibold text-[#243556]">
                            ¿Para qué se usarán estos datos?
                        </p>
                        <p className="mt-1">
                            El nombre ayuda a identificar la orden, el teléfono permite contactar al
                            cliente si hace falta y las notas sirven para comunicar indicaciones al
                            equipo.{' '}
                            <strong className="text-[#243556]">Todos son opcionales.</strong>
                        </p>
                    </div>
                    <div className="mt-7 space-y-5">
                        <label className="block text-sm font-bold text-[#243556]">
                            Nombre <span className="font-normal text-[#8996A9]">(opcional)</span>
                            <div className="relative">
                                <input
                                    value={customerName}
                                    onChange={(event) => {
                                        setPickedName(null)
                                        onNameChange(event.target.value)
                                    }}
                                    onFocus={() => setNameFocused(true)}
                                    autoFocus={autoFocusName}
                                    onBlur={() => setNameFocused(false)}
                                    onKeyDown={(event) => {
                                        if (event.key === 'Escape') setNameFocused(false)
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
                        </label>
                        <label className="block text-sm font-bold text-[#243556]">
                            Teléfono <span className="font-normal text-[#8996A9]">(opcional)</span>
                            <input
                                value={customerPhone}
                                onChange={(event) =>
                                    onPhoneChange(sanitizePhoneInput(event.target.value))
                                }
                                placeholder="Ej. 698119319"
                                maxLength={10}
                                aria-invalid={Boolean(customerPhone) && !phoneValid}
                                inputMode="tel"
                                autoComplete="tel"
                                className="mt-2 w-full rounded-xl border border-[#D7E1EF] bg-white px-3.5 py-3 font-normal text-[#12234A] outline-none focus:border-[#2451C5] focus:ring-4 focus:ring-[#2451C5]/10"
                            />
                            {customerPhone && !phoneValid && (
                                <span className="mt-1.5 block text-xs font-normal text-[#B42318]">
                                    Usa 9 o 10 números juntos, por ejemplo 698119319. No uses +52 ni
                                    guiones.
                                </span>
                            )}
                        </label>
                        {loyaltySlot}
                        <label className="block text-sm font-bold text-[#243556]">
                            Notas <span className="font-normal text-[#8996A9]">(opcional)</span>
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
                                aria-describedby="restaurant-order-notes-counter"
                                rows={4}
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
                        </label>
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
