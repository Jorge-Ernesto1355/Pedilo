/* eslint-disable @next/next/no-img-element -- Product image URLs come directly from the backend. */

'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import type { UseFormSetError } from 'react-hook-form'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronDown, ChevronUp, GripVertical, LoaderCircle, Pencil, Plus, RefreshCw, Trash2, Utensils } from 'lucide-react'
import { friendlyNotificationError, notify } from '@/src/lib/notifications/notify'
import { Modal } from '@/app/components/ui/Modal'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { useInventoryMutations } from '@/app/(protected)/dashboard/inventory/useInventory'
import type { Menu, MenuCategory } from './menu.types'
import type { useCategoryManagement } from './useCategoryManagement'
import { AddProductModalSkeleton } from '../product-management/AddProductModalSkeleton'
import type { ProductRecipeDraft } from '../product-management/AddProductModal'
import { ComboManagerModalSkeleton } from '../product-management/ComboManagerModalSkeleton'
import {
    useProductManagement,
    useProductsByCategory,
} from '../product-management/useProductManagement'
import { isComboProduct, type Product } from '../product-management/product.types'
import type { ProductFormValues } from '../product-management/product.schema'
import {
    CategoryProductsSkeleton,
    CreateMenuEmptyState,
    CreateMenuErrorState,
    MenuDetailSkeleton,
    MenuManagementSkeleton,
} from '../../components/CreateMenuStates'
import {
    CATEGORY_DESCRIPTION_MAX_LENGTH,
    CATEGORY_NAME_MAX_LENGTH,
    MENU_DESCRIPTION_MAX_LENGTH,
    MENU_NAME_MAX_LENGTH,
} from '../../description-limits'
import {
    PackagingPriceInput,
    PackagingSetting,
    parsePackagingInput,
    usePackagingEnabled,
} from '../packaging/PackagingSetting'
import { imageUploadProblem, PRODUCT_IMAGE_MAX_MB } from '@/src/lib/uploads/imageFile'

/** 8 → "8" · 7.5 → "7.50" */
function formatPackaging(value: number | null | undefined) {
    const amount = Number(value ?? 0)
    return Number.isInteger(amount) ? String(amount) : amount.toFixed(2)
}

type MenuManagement = ReturnType<typeof useCategoryManagement>
type ProductManagement = ReturnType<typeof useProductManagement>

const LazyAddProductModal = dynamic(
    () => import('../product-management/AddProductModal').then((module) => module.AddProductModal),
    { loading: () => <AddProductModalSkeleton /> },
)
const LazyComboManagerModal = dynamic(
    () =>
        import('../product-management/ComboManagerModal').then(
            (module) => module.ComboManagerModal,
        ),
    { loading: () => <ComboManagerModalSkeleton /> },
)

function errorMessage(error: unknown, fallback: string) {
    if (!(error instanceof ApiError)) return fallback
    const messages: Record<string, string> = {
        MENU_CONTAINS_PRODUCTS: 'No puedes eliminar este menú mientras contenga productos.',
        CATEGORY_CONTAINS_PRODUCTS:
            'La categoría contiene productos; muévelos a otra categoría para eliminarla.',
        SAME_CATEGORY: 'Selecciona una categoría diferente a la de origen.',
        INVALID_CATEGORY_ORDER:
            'El orden de categorías ya no es válido. Actualiza el menú e inténtalo de nuevo.',
        PRODUCT_SAME_CATEGORY: 'El producto ya pertenece a esa categoría.',
        INVALID_PRODUCT_ORDER:
            'El orden de productos ya no es válido. Actualiza la categoría e inténtalo de nuevo.',
        BUSINESS_ACCESS_DENIED: 'No tienes permiso para administrar este negocio.',
        NOT_AUTHENTICATED: 'Tu sesión expiró. Vuelve a iniciar sesión.',
    }
    return (error.code && messages[error.code]) ?? friendlyNotificationError(error, fallback)
}

function productFieldError(error: ApiError) {
    const backendMessage = error.message.toLowerCase()
    if (
        (error.code === 'VALIDATION_ERROR' || error.status === 400) &&
        backendMessage.includes('price') &&
        backendMessage.includes('10000000')
    ) {
        return 'El precio no puede superar $10,000,000.00. Ingresa un valor menor o igual a ese límite.'
    }

    return null
}

function ReorderStatus({ children }: { children: string }) {
    const reducedMotion = useReducedMotion()

    return (
        <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            role="status"
            aria-live="polite"
            className="mb-2 flex items-center gap-2 rounded-lg border border-[#C9D8FF] bg-[#F4F7FF] px-3 py-2 text-xs font-semibold text-[#2451C5]"
        >
            <LoaderCircle
                className={`size-3.5 shrink-0 ${reducedMotion ? '' : 'animate-spin'}`}
                aria-hidden="true"
            />
            <span>{children}</span>
            <span className="ml-auto hidden text-[10px] font-medium text-[#6B7FAF] sm:inline">
                Actualizando la lista
            </span>
        </motion.div>
    )
}

function CategoryProducts({
    category,
    categories,
    menus,
    productManagement,
}: {
    category: MenuCategory
    categories: MenuCategory[]
    menus: Menu[]
    productManagement: ProductManagement
}) {
    const productsQuery = useProductsByCategory(category.id)
    const inventory = useInventoryMutations()
    const [productModalOpen, setProductModalOpen] = useState(false)
    const [comboModalOpen, setComboModalOpen] = useState(false)
    const [productTypeModalOpen, setProductTypeModalOpen] = useState(false)
    const [newItemType, setNewItemType] = useState<'PRODUCT' | 'COMBO'>('PRODUCT')
    const [editingProduct, setEditingProduct] = useState<Product | null>(null)
    const [draggedProductId, setDraggedProductId] = useState<string | null>(null)
    const [reorderingProductId, setReorderingProductId] = useState<string | null>(null)
    const reducedMotion = useReducedMotion()
    const products = productsQuery.data ?? []

    if (productsQuery.isLoading) return <CategoryProductsSkeleton />

    function saveProduct(
        values: ProductFormValues,
        setError: UseFormSetError<ProductFormValues>,
        recipe: ProductRecipeDraft,
    ) {
        if (productManagement.createProduct.isPending || productManagement.updateProduct.isPending)
            return
        const onError = (error: unknown) => {
            const imageProblem = imageUploadProblem(error, { maxMb: PRODUCT_IMAGE_MAX_MB })
            if (imageProblem) {
                setError('image', {
                    type: 'server',
                    message: `${imageProblem.title}. ${imageProblem.description}`,
                })
                notify.error(imageProblem)
                return
            }
            if (error instanceof ApiError) {
                const priceError = productFieldError(error)
                const description = errorMessage(error, 'Revisa los datos e inténtalo nuevamente.')
                if (priceError) {
                    setError('price', { type: 'server', message: priceError })
                } else {
                    Object.entries(error.fieldErrors).forEach(([field, messages]) => {
                        if (field in values)
                            setError(field as keyof ProductFormValues, {
                                type: 'server',
                                message: messages[0],
                            })
                    })
                    setError('root.server', { type: 'server', message: description })
                }
                notify.error({
                    title: 'No se pudo guardar el producto',
                    description: priceError ?? description,
                })
                return
            }
            setError('root.server', {
                type: 'server',
                message: 'No pudimos guardar el producto. Inténtalo nuevamente.',
            })
            notify.error({
                title: 'No se pudo guardar el producto',
                description: 'Inténtalo nuevamente.',
            })
        }
        if (editingProduct) {
            productManagement.updateProduct.mutate(
                { productId: editingProduct.id, input: values },
                {
                    onSuccess: () => {
                        setProductModalOpen(false)
                        setEditingProduct(null)
                    },
                    onError,
                },
            )
        } else {
            productManagement.createProduct.mutate(
                { categoryId: category.id, input: values },
                {
                    onSuccess: (product) => {
                        setEditingProduct(product)
                        if (recipe.lines.length === 0 && recipe.templateIds.length === 0) return
                        inventory.recipe.mutate(
                            {
                                target: { kind: 'products', id: product.id },
                                lines: recipe.lines,
                                templateIds: recipe.templateIds,
                            },
                            {
                                onError: () =>
                                    notify.error({
                                        title: 'Producto creado, pero no su receta',
                                        description:
                                            'Agrega los ingredientes desde “Ingredientes” en este mismo producto.',
                                    }),
                            },
                        )
                    },
                    onError,
                },
            )
        }
    }

    function dropProduct(targetId: string) {
        if (
            productManagement.reorderProducts.isPending ||
            !draggedProductId ||
            draggedProductId === targetId
        )
            return
        const next = [...products]
        const from = next.findIndex((product) => product.id === draggedProductId)
        const to = next.findIndex((product) => product.id === targetId)
        if (from < 0 || to < 0) return
        const [moved] = next.splice(from, 1)
        next.splice(to, 0, moved)
        setReorderingProductId(draggedProductId)
        setDraggedProductId(null)
        productManagement.reorderProducts.mutate(
            { categoryId: category.id, productIds: next.map((product) => product.id) },
            {
                onError: (error) =>
                    notify.error({
                        title: 'No se pudieron reordenar los productos',
                        description: errorMessage(error, 'Inténtalo nuevamente.'),
                    }),
                onSettled: () => setReorderingProductId(null),
            },
        )
    }

    function removeProduct(product: Product) {
        if (!window.confirm(`¿Eliminar “${product.name}”?`)) return
        productManagement.deleteProduct.mutate(product.id, {
            onError: (error) =>
                notify.error({
                    title: 'No se pudo eliminar el producto',
                    description: errorMessage(error, 'Inténtalo nuevamente.'),
                }),
        })
    }

    return (
        <div className="mt-3 border-t border-[#E8EEF6] pt-3">
            <div className="mb-2 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <span
                        className="grid size-6 place-items-center rounded-md border border-[#D7E1EF] bg-[#F8FAFF] text-[#5572B8]"
                        title="Mover para cambiar el orden"
                        aria-hidden="true"
                    >
                        <GripVertical className="size-3.5" />
                    </span>
                    <p className="text-xs font-semibold text-[#8996A9]">
                        {`${products.length} ${products.length === 1 ? 'producto' : 'productos'}`}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        setEditingProduct(null)
                        setNewItemType('PRODUCT')
                        setProductTypeModalOpen(true)
                    }}
                    disabled={productManagement.reorderProducts.isPending}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-[#2451C5] hover:bg-[#EEF3FF] disabled:cursor-wait disabled:opacity-50"
                >
                    <Plus className="size-3.5" />
                    Agregar producto
                </button>
            </div>
            {productsQuery.isError && (
                <p role="alert" className="text-xs text-[#B42318]">
                    {errorMessage(productsQuery.error, 'No pudimos cargar los productos.')}
                </p>
            )}
            {reorderingProductId && productManagement.reorderProducts.isPending && (
                <ReorderStatus>Guardando el nuevo orden de productos…</ReorderStatus>
            )}
            {!productsQuery.isLoading && !productsQuery.isError && products.length === 0 && (
                <p className="rounded-lg border border-dashed border-[#DCE5F3] px-3 py-3 text-xs text-[#8996A9]">
                    Esta categoría todavía no tiene productos.
                </p>
            )}
            <div className="space-y-2">
                {products.map((product) => (
                    <motion.div
                        key={product.id}
                        layout={!reducedMotion}
                        animate={
                            reorderingProductId === product.id
                                ? { scale: [1, 1.015, 1] }
                                : { scale: 1 }
                        }
                        transition={{ duration: reducedMotion ? 0 : 0.22 }}
                        draggable={!productManagement.reorderProducts.isPending}
                        aria-busy={reorderingProductId === product.id}
                        aria-label={`Reordenar producto ${product.name}`}
                        onDragStart={() => {
                            if (!productManagement.reorderProducts.isPending)
                                setDraggedProductId(product.id)
                        }}
                        onDragEnd={() => setDraggedProductId(null)}
                        onDragOver={(event) => {
                            if (!productManagement.reorderProducts.isPending) event.preventDefault()
                        }}
                        onDrop={() => dropProduct(product.id)}
                        className={`group rounded-lg border bg-white px-3 py-2 transition-colors ${reorderingProductId === product.id ? 'border-[#8EA9F5] bg-[#F8FAFF] ring-2 ring-[#2451C5]/10' : 'border-[#E8EEF6] hover:border-[#B8C8E5]'} ${productManagement.reorderProducts.isPending ? 'cursor-wait' : 'cursor-grab active:cursor-grabbing'}`}
                    >
                        <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                                <GripVertical
                                    className="size-4 shrink-0 text-[#B7C3D5] transition-colors group-hover:text-[#5572B8]"
                                    aria-hidden="true"
                                />
                                <div className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-[#EEF3FF] text-[#2451C5]">
                                    {product.imageUrl ? (
                                        <img
                                            width={36}
                                            height={36}
                                            src={product.imageUrl}
                                            alt=""
                                            className="h-full w-full object-cover"
                                        />
                                    ) : (
                                        <span className="text-xs">☰</span>
                                    )}
                                </div>
                                <div className="min-w-0">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <p className="truncate text-sm font-semibold text-[#243556]">
                                            {product.name}
                                        </p>
                                        {isComboProduct(product) && (
                                            <span className="shrink-0 rounded border border-[#D6E1FA] bg-[#F2F6FF] px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-[#3156A8]">
                                                COMBO
                                            </span>
                                        )}
                                    </div>
                                    {product.description && (
                                        <p className="truncate text-xs text-[#8996A9]">
                                            {product.description}
                                        </p>
                                    )}
                                    <p className="mt-0.5 text-xs font-bold text-[#2451C5]">
                                        ${Number(product.price).toFixed(2)}
                                    </p>
                                </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                                <button
                                    type="button"
                                    onClick={() =>
                                        productManagement.updateProductStatus.mutate({
                                            productId: product.id,
                                            active: !(product.active ?? product.isAvailable),
                                        })
                                    }
                                    disabled={productManagement.reorderProducts.isPending}
                                    className={`rounded px-1.5 py-1 text-[11px] font-semibold disabled:cursor-wait disabled:opacity-50 ${(product.active ?? product.isAvailable) ? 'text-[#23794A]' : 'text-[#8996A9]'}`}
                                >
                                    {(product.active ?? product.isAvailable)
                                        ? 'Disponible'
                                        : 'No disponible'}
                                </button>
                                <button data-tooltip="Edita este producto"
                                    type="button"
                                    aria-label={`Editar ${product.name}`}
                                    onClick={() => {
                                        setEditingProduct(product)
                                        if (isComboProduct(product)) setComboModalOpen(true)
                                        else setProductModalOpen(true)
                                    }}
                                    disabled={productManagement.reorderProducts.isPending}
                                    className="grid size-7 place-items-center rounded text-[#65738A] hover:bg-[#EEF3FF] hover:text-[#1E40AF] disabled:cursor-wait disabled:opacity-50"
                                >
                                    <Pencil className="size-3.5" />
                                </button>
                                <button data-tooltip="Elimina este producto"
                                    type="button"
                                    aria-label={`Eliminar ${product.name}`}
                                    onClick={() => removeProduct(product)}
                                    disabled={productManagement.reorderProducts.isPending}
                                    className="grid size-7 place-items-center rounded text-[#65738A] hover:bg-[#FDECEC] hover:text-[#B42318] disabled:cursor-wait disabled:opacity-50"
                                >
                                    <Trash2 className="size-3.5" />
                                </button>
                            </div>
                        </div>
                        <div className="mt-2 flex items-center gap-2 border-t border-[#E8EEF6] pt-2">
                            <span className="text-[11px] text-[#8996A9]">Mover a</span>
                            <select
                                aria-label={`Mover ${product.name}`}
                                value={product.categoryId}
                                onChange={(event) => {
                                    if (event.target.value !== category.id)
                                        productManagement.moveProductToCategory.mutate({
                                            productId: product.id,
                                            sourceCategoryId: category.id,
                                            targetCategoryId: event.target.value,
                                        })
                                }}
                                disabled={productManagement.reorderProducts.isPending}
                                className="min-w-0 flex-1 rounded border border-[#D7E1EF] bg-white px-1.5 py-1 text-[11px] disabled:cursor-wait disabled:opacity-50"
                            >
                                <option value={category.id}>{category.name}</option>
                                {categories
                                    .filter((target) => target.id !== category.id)
                                    .map((target) => (
                                        <option key={target.id} value={target.id}>
                                            {target.name}
                                        </option>
                                    ))}
                            </select>
                        </div>
                    </motion.div>
                ))}
            </div>
            <LazyAddProductModal
                open={productModalOpen && !isComboProduct(editingProduct)}
                categoryName={category.name}
                categoryPackagingPrice={category.packagingPrice}
                product={isComboProduct(editingProduct) ? null : editingProduct}
                isSaving={
                    productManagement.createProduct.isPending ||
                    productManagement.updateProduct.isPending
                }
                onClose={() => {
                    setProductModalOpen(false)
                    setEditingProduct(null)
                }}
                onSave={saveProduct}
            />
            <Modal
                open={productTypeModalOpen}
                testId="product-type-dialog"
                onClose={() => setProductTypeModalOpen(false)}
                title="¿Qué vas a agregar?"
                description="Elige cómo quieres que aparezca este artículo en tu menú."
                size="lg"
                footer={
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
                        <button
                            type="button"
                            onClick={() => setProductTypeModalOpen(false)}
                            className="rounded-lg border border-[#D7E1EF] px-4 py-2 text-sm font-semibold text-[#43536E]"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            className="rounded-lg bg-[#1E40AF] px-4 py-2 text-sm font-semibold text-white"
                            onClick={() => {
                                setProductTypeModalOpen(false)
                                if (newItemType === 'COMBO') setComboModalOpen(true)
                                else setProductModalOpen(true)
                            }}
                        >
                            Continuar con {newItemType === 'PRODUCT' ? 'producto' : 'combo'}
                        </button>
                    </div>
                }
            >
                <div className="grid gap-3 sm:grid-cols-2">
                    <button
                        type="button"
                        aria-pressed={newItemType === 'PRODUCT'}
                        onClick={() => setNewItemType('PRODUCT')}
                        className={`rounded-xl border p-4 text-left transition ${newItemType === 'PRODUCT' ? 'border-[#7392E6] bg-[#F4F7FF] ring-2 ring-[#2451C5]/10' : 'border-[#E3E9F1] hover:bg-[#FAFCFE]'}`}
                    >
                        <span className="grid size-9 place-items-center rounded-lg bg-[#EAF0FF] text-[#2451C5]">
                            <Plus className="size-4" />
                        </span>
                        <span className="mt-3 block text-sm font-bold text-[#243556]">
                            Producto
                        </span>
                        <span className="mt-1 block text-xs leading-5 text-[#65738A]">
                            El cliente compra exactamente este producto.
                        </span>
                    </button>
                    <button
                        type="button"
                        aria-pressed={newItemType === 'COMBO'}
                        onClick={() => setNewItemType('COMBO')}
                        className={`rounded-xl border p-4 text-left transition ${newItemType === 'COMBO' ? 'border-[#7392E6] bg-[#F4F7FF] ring-2 ring-[#2451C5]/10' : 'border-[#E3E9F1] hover:bg-[#FAFCFE]'}`}
                    >
                        <span className="grid size-9 place-items-center rounded-lg bg-[#EEF3FF] text-[#2451C5]">
                            <Utensils className="size-4" />
                        </span>
                        <span className="mt-3 block text-sm font-bold text-[#243556]">Combo</span>
                        <span className="mt-1 block text-xs leading-5 text-[#65738A]">
                            Combina productos y permite que el cliente elija opciones.
                        </span>
                    </button>
                </div>
            </Modal>
            {comboModalOpen && (
                <LazyComboManagerModal
                    open={comboModalOpen}
                    categoryId={category.id}
                    categoryName={category.name}
                    menus={menus}
                    combo={isComboProduct(editingProduct) ? editingProduct : null}
                    onClose={() => {
                        setComboModalOpen(false)
                        setEditingProduct(null)
                    }}
                />
            )}
        </div>
    )
}

export function MenuManagementPanel({ management }: { management: MenuManagement }) {
    const { menus, selectedMenu, selectedMenuId, selectMenu, menusQuery, menuQuery } = management
    const [editingMenu, setEditingMenu] = useState(false)
    const [menuName, setMenuName] = useState('')
    const [menuDescription, setMenuDescription] = useState('')
    const [categoryFormOpen, setCategoryFormOpen] = useState(false)
    const [categoryName, setCategoryName] = useState('')
    const [categoryDescription, setCategoryDescription] = useState('')
    const [categoryPackaging, setCategoryPackaging] = useState('')
    const [editingCategory, setEditingCategory] = useState<MenuCategory | null>(null)
    const [editingPackaging, setEditingPackaging] = useState('')
    const packagingEnabled = usePackagingEnabled()
    const [movingCategory, setMovingCategory] = useState<MenuCategory | null>(null)
    const [targetCategoryId, setTargetCategoryId] = useState('')
    const [draggedCategoryId, setDraggedCategoryId] = useState<string | null>(null)
    const [reorderingCategoryId, setReorderingCategoryId] = useState<string | null>(null)
    const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<Set<string>>(() => new Set())
    const reducedMotion = useReducedMotion()
    const productManagement = useProductManagement()

    if (menusQuery.isLoading) return <MenuManagementSkeleton />

    function startEditingMenu() {
        if (!selectedMenu) return
        setMenuName(selectedMenu.name)
        setMenuDescription(selectedMenu.description ?? '')
        setEditingMenu(true)
    }

    function saveMenu() {
        if (management.updateMenu.isPending) return
        if (!selectedMenu || !menuName.trim()) {
            notify.warning({
                title: 'Falta el nombre del menú',
                description: 'Escribe un nombre para continuar.',
            })
            return
        }
        if (menuName.trim().length > MENU_NAME_MAX_LENGTH) {
            notify.warning({
                title: 'Nombre demasiado largo',
                description: `Usa ${MENU_NAME_MAX_LENGTH} caracteres o menos.`,
            })
            return
        }
        management.updateMenu.mutate(
            {
                menuId: selectedMenu.id,
                input: { name: menuName.trim(), description: menuDescription.trim() },
            },
            { onSuccess: () => setEditingMenu(false) },
        )
    }

    function saveCategory() {
        if (management.createCategory.isPending) return
        if (!selectedMenu || !categoryName.trim()) {
            notify.warning({
                title: 'Falta el nombre de la categoría',
                description: 'Escribe un nombre para continuar.',
            })
            return
        }
        if (categoryName.trim().length > CATEGORY_NAME_MAX_LENGTH) {
            notify.warning({
                title: 'Nombre demasiado largo',
                description: `Usa ${CATEGORY_NAME_MAX_LENGTH} caracteres o menos.`,
            })
            return
        }
        const packagingPrice = parsePackagingInput(categoryPackaging)
        if (packagingEnabled && packagingPrice === undefined) {
            notify.warning({
                title: 'Revisa el costo del desechable',
                description: 'Escribe un monto como 5 o 7.50, o déjalo vacío si no cobra.',
            })
            return
        }
        management.createCategory.mutate(
            {
                menuId: selectedMenu.id,
                input: {
                    name: categoryName.trim(),
                    description: categoryDescription.trim(),
                    ...(packagingEnabled ? { packagingPrice } : {}),
                },
            },
            {
                onSuccess: () => {
                    setCategoryFormOpen(false)
                    setCategoryName('')
                    setCategoryDescription('')
                    setCategoryPackaging('')
                },
            },
        )
    }

    function saveEditedCategory() {
        if (management.updateCategory.isPending) return
        if (!editingCategory || !editingCategory.name.trim()) return
        if (editingCategory.name.trim().length > CATEGORY_NAME_MAX_LENGTH) {
            notify.warning({
                title: 'Nombre demasiado largo',
                description: `Usa ${CATEGORY_NAME_MAX_LENGTH} caracteres o menos.`,
            })
            return
        }
        const packagingPrice = parsePackagingInput(editingPackaging)
        if (packagingEnabled && packagingPrice === undefined) {
            notify.warning({
                title: 'Revisa el costo del desechable',
                description: 'Escribe un monto como 5 o 7.50, o déjalo vacío si no cobra.',
            })
            return
        }
        management.updateCategory.mutate(
            {
                categoryId: editingCategory.id,
                input: {
                    name: editingCategory.name.trim(),
                    description: editingCategory.description ?? '',
                    ...(packagingEnabled ? { packagingPrice } : {}),
                },
            },
            { onSuccess: () => setEditingCategory(null) },
        )
    }

    function deleteCategory(category: MenuCategory) {
        if (management.deleteCategory.isPending) return
        management.deleteCategory.mutate(category.id, {
            onSuccess: () =>
                notify.success({
                    title: 'Categoría eliminada',
                    description: 'La categoría se eliminó del menú.',
                }),
            onError: (error) => {
                if (error instanceof ApiError && error.code === 'CATEGORY_CONTAINS_PRODUCTS') {
                    setMovingCategory(category)
                    setTargetCategoryId('')
                    return
                }
                notify.error({
                    title: 'No se pudo eliminar la categoría',
                    description: errorMessage(error, 'Inténtalo nuevamente.'),
                })
            },
        })
    }

    function confirmDeleteMenu() {
        if (management.deleteMenu.isPending) return
        if (!selectedMenu || !window.confirm(`¿Eliminar el menú “${selectedMenu.name}”?`)) return
        management.deleteMenu.mutate(selectedMenu.id, {
            onError: (error) =>
                notify.error({
                    title: 'No se pudo eliminar el menú',
                    description: errorMessage(error, 'Inténtalo nuevamente.'),
                }),
        })
    }

    function reorderCategories(categoryIds: string[]) {
        if (!selectedMenu || management.reorderCategories.isPending) return
        management.reorderCategories.mutate(
            { menuId: selectedMenu.id, categoryIds },
            {
                onError: (error) =>
                    notify.error({
                        title: 'No se pudieron reordenar las categorías',
                        description: errorMessage(error, 'Inténtalo nuevamente.'),
                    }),
                onSettled: () => setReorderingCategoryId(null),
            },
        )
    }

    function dropCategory(targetId: string) {
        if (
            management.reorderCategories.isPending ||
            !selectedMenu ||
            !draggedCategoryId ||
            draggedCategoryId === targetId
        )
            return
        const next = [...(selectedMenu.categories ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
        const from = next.findIndex((category) => category.id === draggedCategoryId)
        const to = next.findIndex((category) => category.id === targetId)
        if (from < 0 || to < 0) return
        const [moved] = next.splice(from, 1)
        next.splice(to, 0, moved)
        setReorderingCategoryId(draggedCategoryId)
        setDraggedCategoryId(null)
        reorderCategories(next.map((category) => category.id))
    }

    function toggleCategoryProducts(categoryId: string) {
        setCollapsedCategoryIds((current) => {
            const next = new Set(current)
            if (next.has(categoryId)) next.delete(categoryId)
            else next.add(categoryId)
            return next
        })
    }

    function moveAndDelete() {
        if (!movingCategory || !targetCategoryId || movingCategory.id === targetCategoryId) return
        management.moveProductsAndDeleteCategory.mutate(
            { categoryId: movingCategory.id, targetCategoryId },
            {
                onSuccess: () => {
                    setMovingCategory(null)
                    setTargetCategoryId('')
                },
                onError: (error) =>
                    notify.error({
                        title: 'No se pudieron mover los productos',
                        description: errorMessage(error, 'Inténtalo nuevamente.'),
                    }),
            },
        )
    }

    return (
        <section
            className="rounded-[24px] border border-[#DCE5F3] bg-white p-5 shadow-[0_22px_70px_-52px_rgba(19,49,117,.4)] sm:p-6"
            aria-labelledby="menus-title"
        >
            <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                    <p className="text-xs font-bold uppercase tracking-[.15em] text-[#2451C5]">
                        Administración
                    </p>
                    <h2
                        id="menus-title"
                        className="mt-1 font-display text-2xl tracking-[-.05em] text-[#10224A]"
                    >
                        Tus menús
                    </h2>
                </div>
                <button data-tooltip="Vuelve a cargar los menús"
                    type="button"
                    onClick={() => void menusQuery.refetch()}
                    aria-label="Actualizar menús"
                    className="grid size-9 place-items-center rounded-lg text-[#65738A] transition hover:bg-[#F5F8FC] hover:text-[#1E40AF]"
                >
                    <RefreshCw className="size-4" />
                </button>
            </div>
            {menus.length > 0 && <PackagingSetting />}
            {menusQuery.isError && (
                <CreateMenuErrorState
                    title="No pudimos cargar tus menús"
                    description={errorMessage(
                        menusQuery.error,
                        'No logramos consultar la configuración de tus menús.',
                    )}
                    onRetry={() => void menusQuery.refetch()}
                />
            )}
            {!menusQuery.isLoading && !menusQuery.isError && menus.length === 0 && (
                <CreateMenuEmptyState
                    title="Aún no tienes menús"
                    description="Crea tu primer menú para organizar tus categorías y productos."
                    actionLabel="Crear menú"
                    onAction={management.open}
                />
            )}
            {menus.length > 0 && (
                <div className="grid gap-5 lg:grid-cols-[minmax(180px,.7fr)_minmax(0,1.3fr)]">
                    <div className="space-y-2">
                        {menus.map((menu) => (
                            <button
                                key={menu.id}
                                type="button"
                                onClick={() => selectMenu(menu.id)}
                                onPointerEnter={() => management.prefetchMenu(menu.id)}
                                onFocus={() => management.prefetchMenu(menu.id)}
                                onTouchStart={() => management.prefetchMenu(menu.id)}
                                className={`w-full rounded-xl border px-3.5 py-3 text-left transition ${selectedMenuId === menu.id ? 'border-[#2451C5] bg-[#EEF3FF]' : 'border-[#E8EEF6] hover:border-[#BFCDE1]'}`}
                            >
                                <span className="flex items-center justify-between gap-2">
                                    <span className="truncate text-sm font-semibold text-[#243556]">
                                        {menu.name}
                                    </span>
                                    <span
                                        className={`size-2 shrink-0 rounded-full ${menu.isActive ? 'bg-[#39A86B]' : 'bg-[#C8D1DE]'}`}
                                    />
                                </span>
                                <span className="mt-1 block text-xs text-[#8996A9]">
                                    {menu.categories?.length ?? 0} categorías
                                </span>
                            </button>
                        ))}
                    </div>
                    <div className="min-w-0 border-t border-[#E8EEF6] pt-5 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
                        {menuQuery.isLoading && <MenuDetailSkeleton />}
                        {!menuQuery.isLoading && menuQuery.isError && (
                            <CreateMenuErrorState
                                title="No pudimos abrir este menú"
                                description={errorMessage(
                                    menuQuery.error,
                                    'No logramos cargar sus categorías y productos.',
                                )}
                                onRetry={() => void menuQuery.refetch()}
                            />
                        )}
                        {!menuQuery.isLoading && !menuQuery.isError && !selectedMenu && (
                            <div className="grid min-h-[360px] place-items-center rounded-2xl border border-dashed border-[#C7D5E9] bg-[#FBFCFE] p-6 text-center sm:p-10">
                                <div className="max-w-xs">
                                    <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#EAF0FF] text-[#2451C5]">
                                        <Utensils className="size-5" />
                                    </div>
                                    <h3 className="mt-4 font-display text-xl text-[#243556]">
                                        Elige un menú para empezar
                                    </h3>
                                    <p className="mt-2 text-sm leading-6 text-[#65738A]">
                                        Selecciona un menú de la lista para administrar sus
                                        categorías, productos y opciones.
                                    </p>
                                    <p className="mt-4 text-xs font-semibold text-[#8996A9]">
                                        Tus cambios aparecerán aquí sin salir de esta página.
                                    </p>
                                </div>
                            </div>
                        )}
                        {!menuQuery.isLoading && selectedMenu && (
                            <>
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <h3 className="text-lg font-bold text-[#243556]">
                                            {selectedMenu.name}
                                        </h3>
                                        {selectedMenu.description && (
                                            <p className="mt-1 text-sm text-[#65738A]">
                                                {selectedMenu.description}
                                            </p>
                                        )}
                                        <p className="mt-2 text-xs font-semibold text-[#8996A9]">
                                            {selectedMenu.isActive ? 'Activo' : 'Inactivo'}
                                        </p>
                                    </div>
                                    <div className="flex shrink-0 gap-1">
                                        <button data-tooltip="Edita este menú"
                                            type="button"
                                            aria-label="Editar menú"
                                            onClick={startEditingMenu}
                                            className="grid size-8 place-items-center rounded-lg text-[#65738A] hover:bg-[#F5F8FC] hover:text-[#1E40AF]"
                                        >
                                            <Pencil className="size-3.5" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                management.updateMenuStatus.mutate({
                                                    menuId: selectedMenu.id,
                                                    isActive: !selectedMenu.isActive,
                                                })
                                            }
                                            disabled={management.updateMenuStatus.isPending}
                                            className="whitespace-nowrap rounded-lg px-2 py-1.5 text-xs font-semibold text-[#2451C5] hover:bg-[#EEF3FF] disabled:cursor-wait disabled:opacity-50"
                                        >
                                            {selectedMenu.isActive
                                                ? 'Desactivar menú'
                                                : 'Activar menú'}
                                        </button>
                                        <button data-tooltip="Elimina este menú"
                                            type="button"
                                            aria-label="Eliminar menú"
                                            onClick={confirmDeleteMenu}
                                            disabled={management.deleteMenu.isPending}
                                            className="grid size-8 place-items-center rounded-lg text-[#65738A] hover:bg-[#FDECEC] hover:text-[#B42318] disabled:cursor-wait disabled:opacity-50"
                                        >
                                            <Trash2 className="size-3.5" />
                                        </button>
                                    </div>
                                </div>
                                <div className="mt-5 flex items-center justify-between gap-3">
                                    <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[.13em] text-[#8996A9]">
                                        <GripVertical
                                            className="size-3.5 text-[#5572B8]"
                                            aria-hidden="true"
                                        />
                                        Categorías
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() => setCategoryFormOpen((current) => !current)}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-[#2451C5] hover:bg-[#EEF3FF]"
                                    >
                                        <Plus className="size-3.5" />
                                        Agregar categoría
                                    </button>
                                </div>
                                {categoryFormOpen && (
                                    <div className="mt-3 space-y-2 rounded-xl border border-[#DCE5F3] bg-[#FBFCFE] p-3">
                                        <input
                                            value={categoryName}
                                            maxLength={CATEGORY_NAME_MAX_LENGTH}
                                            onChange={(event) =>
                                                setCategoryName(event.target.value)
                                            }
                                            placeholder="Nombre de categoría"
                                            className="w-full rounded-lg border border-[#D7E1EF] px-3 py-2 text-sm outline-none focus:border-[#2451C5]"
                                        />
                                        <p className="text-right text-xs text-[#8996A9]">
                                            {categoryName.length}/{CATEGORY_NAME_MAX_LENGTH}
                                        </p>
                                        <textarea
                                            value={categoryDescription}
                                            onChange={(event) =>
                                                setCategoryDescription(event.target.value)
                                            }
                                            placeholder="Descripción (opcional)"
                                            rows={2}
                                            maxLength={CATEGORY_DESCRIPTION_MAX_LENGTH}
                                            className="w-full resize-none rounded-lg border border-[#D7E1EF] px-3 py-2 text-sm outline-none focus:border-[#2451C5]"
                                        />
                                        <p className="text-right text-xs text-[#8996A9]">
                                            {categoryDescription.length}/
                                            {CATEGORY_DESCRIPTION_MAX_LENGTH}
                                        </p>
                                        {packagingEnabled && (
                                            <div className="pb-1">
                                                <label
                                                    htmlFor="new-category-packaging"
                                                    className="mb-1 block text-xs font-semibold text-[#243556]"
                                                >
                                                    Desechable por pieza{' '}
                                                    <span className="font-normal text-[#8996A9]">
                                                        (vacío = no cobra)
                                                    </span>
                                                </label>
                                                <PackagingPriceInput
                                                    id="new-category-packaging"
                                                    value={categoryPackaging}
                                                    onChange={setCategoryPackaging}
                                                />
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            onClick={saveCategory}
                                            disabled={management.createCategory.isPending}
                                            className="rounded-lg bg-[#1E40AF] px-3 py-2 text-xs font-bold text-white disabled:opacity-60"
                                        >
                                            {management.createCategory.isPending
                                                ? 'Guardando…'
                                                : 'Guardar categoría'}
                                        </button>
                                    </div>
                                )}
                                {(selectedMenu.categories ?? []).length === 0 ? (
                                    <div className="mt-3">
                                        <CreateMenuEmptyState
                                            title="Aún no tienes categorías"
                                            description="Crea una categoría para organizar los productos de este menú."
                                            actionLabel="Crear categoría"
                                            onAction={() => setCategoryFormOpen(true)}
                                        />
                                    </div>
                                ) : (
                                    <div className="mt-3 space-y-2">
                                        {reorderingCategoryId &&
                                            management.reorderCategories.isPending && (
                                                <ReorderStatus>
                                                    Guardando el nuevo orden de categorías…
                                                </ReorderStatus>
                                            )}
                                        {[...(selectedMenu.categories ?? [])]
                                            .sort((a, b) => a.sortOrder - b.sortOrder)
                                            .map((category) => (
                                                <motion.div
                                                    key={category.id}
                                                    layout={!reducedMotion}
                                                    animate={
                                                        reorderingCategoryId === category.id
                                                            ? { scale: [1, 1.01, 1] }
                                                            : { scale: 1 }
                                                    }
                                                    transition={{
                                                        duration: reducedMotion ? 0 : 0.22,
                                                    }}
                                                    draggable={
                                                        !management.reorderCategories.isPending
                                                    }
                                                    aria-busy={reorderingCategoryId === category.id}
                                                    aria-label={`Reordenar categoría ${category.name}`}
                                                    onDragStart={() => {
                                                        if (!management.reorderCategories.isPending)
                                                            setDraggedCategoryId(category.id)
                                                    }}
                                                    onDragEnd={() => setDraggedCategoryId(null)}
                                                    onDragOver={(event) => {
                                                        if (!management.reorderCategories.isPending)
                                                            event.preventDefault()
                                                    }}
                                                    onDrop={() => dropCategory(category.id)}
                                                    className={`group rounded-xl border bg-[#FBFCFE] px-3 py-2.5 transition-colors ${reorderingCategoryId === category.id ? 'border-[#8EA9F5] bg-[#F8FAFF] ring-2 ring-[#2451C5]/10' : 'border-[#E8EEF6] hover:border-[#B8C8E5]'} ${management.reorderCategories.isPending ? 'cursor-wait' : 'cursor-grab active:cursor-grabbing'}`}
                                                >
                                                    <div className="flex items-start justify-between gap-3">
                                                        <div className="flex min-w-0 items-start gap-2.5">
                                                            <GripVertical
                                                                className="mt-0.5 size-4 shrink-0 text-[#B7C3D5] transition-colors group-hover:text-[#5572B8]"
                                                                aria-hidden="true"
                                                            />
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-semibold text-[#243556]">
                                                                    {category.name}
                                                                </p>
                                                                {category.description && (
                                                                    <p className="mt-0.5 text-xs text-[#8996A9]">
                                                                        {category.description}
                                                                    </p>
                                                                )}
                                                                <p className="mt-1 text-[11px] text-[#8996A9]">
                                                                    {packagingEnabled &&
                                                                        Number(
                                                                            category.packagingPrice ??
                                                                                0,
                                                                        ) > 0 && (
                                                                            <>
                                                                                <span className="font-semibold text-[#8A4300]">
                                                                                    Desechable $
                                                                                    {formatPackaging(
                                                                                        category.packagingPrice,
                                                                                    )}
                                                                                </span>
                                                                                <span className="mx-1 text-[#C2CCDA]">
                                                                                    ·
                                                                                </span>
                                                                            </>
                                                                        )}
                                                                    {category.isActive
                                                                        ? 'Activa'
                                                                        : 'Inactiva'}{' '}
                                                                    <span className="mx-1 text-[#C2CCDA]">
                                                                        ·
                                                                    </span>
                                                                    <span className="text-[#5572B8]">
                                                                        Orden
                                                                    </span>
                                                                </p>
                                                            </div>
                                                        </div>
                                                        <div className="flex shrink-0 gap-1">
                                                            <button
                                                                type="button"
                                                                aria-label={`${collapsedCategoryIds.has(category.id) ? 'Mostrar' : 'Minimizar'} productos de ${category.name}`}
                                                                aria-expanded={
                                                                    !collapsedCategoryIds.has(
                                                                        category.id,
                                                                    )
                                                                }
                                                                aria-controls={`category-products-${category.id}`}
                                                                onClick={() =>
                                                                    toggleCategoryProducts(
                                                                        category.id,
                                                                    )
                                                                }
                                                                className="grid size-7 place-items-center rounded text-[#65738A] hover:bg-[#EEF3FF] hover:text-[#1E40AF]"
                                                            >
                                                                {collapsedCategoryIds.has(
                                                                    category.id,
                                                                ) ? (
                                                                    <ChevronDown className="size-3.5" />
                                                                ) : (
                                                                    <ChevronUp className="size-3.5" />
                                                                )}
                                                            </button>
                                                            <button data-tooltip="Edita esta categoría"
                                                                type="button"
                                                                aria-label={`Editar ${category.name}`}
                                                                onClick={() => {
                                                                    setEditingCategory({
                                                                        ...category,
                                                                    })
                                                                    setEditingPackaging(
                                                                        category.packagingPrice
                                                                            ? formatPackaging(
                                                                                  category.packagingPrice,
                                                                              )
                                                                            : '',
                                                                    )
                                                                }}
                                                                disabled={
                                                                    management.reorderCategories
                                                                        .isPending
                                                                }
                                                                className="grid size-7 place-items-center rounded text-[#65738A] hover:bg-[#EEF3FF] hover:text-[#1E40AF]"
                                                            >
                                                                <Pencil className="size-3.5" />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                aria-label={`${category.isActive ? 'Desactivar' : 'Activar'} categoría ${category.name}`}
                                                                onClick={() =>
                                                                    management.updateCategoryStatus.mutate(
                                                                        {
                                                                            categoryId: category.id,
                                                                            isActive:
                                                                                !category.isActive,
                                                                        },
                                                                    )
                                                                }
                                                                disabled={
                                                                    management.updateCategoryStatus
                                                                        .isPending ||
                                                                    management.reorderCategories
                                                                        .isPending
                                                                }
                                                                className="whitespace-nowrap rounded px-1.5 py-1 text-[11px] font-semibold text-[#2451C5] hover:bg-[#EEF3FF] disabled:cursor-wait disabled:opacity-50"
                                                            >
                                                                {category.isActive
                                                                    ? 'Desactivar'
                                                                    : 'Activar'}
                                                            </button>
                                                            <button data-tooltip="Elimina esta categoría"
                                                                type="button"
                                                                aria-label={`Eliminar ${category.name}`}
                                                                onClick={() => {
                                                                    if (
                                                                        window.confirm(
                                                                            `¿Eliminar “${category.name}”?`,
                                                                        )
                                                                    )
                                                                        deleteCategory(category)
                                                                }}
                                                                disabled={
                                                                    management.deleteCategory
                                                                        .isPending ||
                                                                    management.reorderCategories
                                                                        .isPending
                                                                }
                                                                className="grid size-7 place-items-center rounded text-[#65738A] hover:bg-[#FDECEC] hover:text-[#B42318] disabled:cursor-wait disabled:opacity-50"
                                                            >
                                                                <Trash2 className="size-3.5" />
                                                            </button>
                                                        </div>
                                                    </div>
                                                    <AnimatePresence initial={false}>
                                                        {!collapsedCategoryIds.has(category.id) && (
                                                            <motion.div
                                                                id={`category-products-${category.id}`}
                                                                initial={
                                                                    reducedMotion
                                                                        ? false
                                                                        : { height: 0, opacity: 0 }
                                                                }
                                                                animate={{
                                                                    height: 'auto',
                                                                    opacity: 1,
                                                                }}
                                                                exit={
                                                                    reducedMotion
                                                                        ? undefined
                                                                        : { height: 0, opacity: 0 }
                                                                }
                                                                transition={{
                                                                    duration: reducedMotion
                                                                        ? 0
                                                                        : 0.2,
                                                                    ease: [0.22, 1, 0.36, 1],
                                                                }}
                                                                className="overflow-hidden"
                                                            >
                                                                <CategoryProducts
                                                                    category={category}
                                                                    categories={
                                                                        selectedMenu.categories ??
                                                                        []
                                                                    }
                                                                    menus={menus}
                                                                    productManagement={
                                                                        productManagement
                                                                    }
                                                                />
                                                            </motion.div>
                                                        )}
                                                    </AnimatePresence>
                                                </motion.div>
                                            ))}
                                    </div>
                                )}
                            </>
                        )}
                    </div>
                </div>
            )}

            <Modal
                open={editingMenu}
                onClose={() => setEditingMenu(false)}
                title="Editar menú"
                description="Actualiza la información del menú."
                footer={
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setEditingMenu(false)}
                            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#65738A]"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            onClick={saveMenu}
                            disabled={management.updateMenu.isPending}
                            className="rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white"
                        >
                            {management.updateMenu.isPending ? 'Guardando…' : 'Guardar'}
                        </button>
                    </div>
                }
            >
                <div className="space-y-4">
                    <input
                        value={menuName}
                        maxLength={MENU_NAME_MAX_LENGTH}
                        onChange={(event) => setMenuName(event.target.value)}
                        placeholder="Nombre del menú"
                        className="w-full rounded-xl border border-[#D7E1EF] px-3.5 py-3 text-sm"
                    />
                    <p className="text-right text-xs text-[#8996A9]">
                        {menuName.length}/{MENU_NAME_MAX_LENGTH}
                    </p>
                    <textarea
                        value={menuDescription}
                        onChange={(event) => setMenuDescription(event.target.value)}
                        placeholder="Descripción (opcional)"
                        rows={3}
                        maxLength={MENU_DESCRIPTION_MAX_LENGTH}
                        className="w-full resize-none rounded-xl border border-[#D7E1EF] px-3.5 py-3 text-sm"
                    />
                    <p className="text-right text-xs text-[#8996A9]">
                        {menuDescription.length}/{MENU_DESCRIPTION_MAX_LENGTH}
                    </p>
                </div>
            </Modal>
            <Modal
                open={Boolean(editingCategory)}
                onClose={() => setEditingCategory(null)}
                title="Editar categoría"
                description="Actualiza el nombre o la descripción sin modificar sus productos."
                footer={
                    editingCategory ? (
                        <div className="flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setEditingCategory(null)}
                                className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#65738A]"
                            >
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={saveEditedCategory}
                                disabled={management.updateCategory.isPending}
                                className="rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white"
                            >
                                {management.updateCategory.isPending ? 'Guardando…' : 'Guardar'}
                            </button>
                        </div>
                    ) : undefined
                }
            >
                <div className="space-y-4">
                    {editingCategory && (
                        <>
                            <input
                                value={editingCategory.name}
                                maxLength={CATEGORY_NAME_MAX_LENGTH}
                                onChange={(event) =>
                                    setEditingCategory({
                                        ...editingCategory,
                                        name: event.target.value,
                                    })
                                }
                                placeholder="Nombre de categoría"
                                className="w-full rounded-xl border border-[#D7E1EF] px-3.5 py-3 text-sm"
                            />
                            <p className="text-right text-xs text-[#8996A9]">
                                {editingCategory.name.length}/{CATEGORY_NAME_MAX_LENGTH}
                            </p>
                            <textarea
                                value={editingCategory.description ?? ''}
                                onChange={(event) =>
                                    setEditingCategory({
                                        ...editingCategory,
                                        description: event.target.value,
                                    })
                                }
                                placeholder="Descripción (opcional)"
                                rows={3}
                                maxLength={CATEGORY_DESCRIPTION_MAX_LENGTH}
                                className="w-full resize-none rounded-xl border border-[#D7E1EF] px-3.5 py-3 text-sm"
                            />
                            <p className="text-right text-xs text-[#8996A9]">
                                {(editingCategory.description ?? '').length}/
                                {CATEGORY_DESCRIPTION_MAX_LENGTH}
                            </p>
                            {packagingEnabled && (
                                <div className="border-t border-[#E8EEF6] pt-4">
                                    <label
                                        htmlFor="edit-category-packaging"
                                        className="mb-1 block text-sm font-semibold text-[#243556]"
                                    >
                                        Desechable por pieza para llevar
                                    </label>
                                    <p className="mb-2 text-xs leading-5 text-[#8996A9]">
                                        Lo heredan todos sus productos. Déjalo vacío si esta
                                        categoría no cobra desechable.
                                    </p>
                                    <PackagingPriceInput
                                        id="edit-category-packaging"
                                        value={editingPackaging}
                                        onChange={setEditingPackaging}
                                    />
                                </div>
                            )}
                        </>
                    )}
                </div>
            </Modal>
            <Modal
                open={Boolean(movingCategory)}
                onClose={() => setMovingCategory(null)}
                title="Mover productos"
                description="Esta categoría contiene productos. Elige otra categoría para moverlos antes de eliminarla."
                footer={
                    <div className="flex justify-end gap-2">
                        <button
                            type="button"
                            onClick={() => setMovingCategory(null)}
                            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[#65738A]"
                        >
                            Cancelar
                        </button>
                        <button
                            type="button"
                            disabled={
                                !targetCategoryId ||
                                management.moveProductsAndDeleteCategory.isPending
                            }
                            onClick={moveAndDelete}
                            className="rounded-xl bg-[#1E40AF] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"
                        >
                            Mover y eliminar
                        </button>
                    </div>
                }
            >
                <div className="space-y-4">
                    <select
                        value={targetCategoryId}
                        onChange={(event) => setTargetCategoryId(event.target.value)}
                        className="w-full rounded-xl border border-[#D7E1EF] bg-white px-3.5 py-3 text-sm"
                    >
                        <option value="">Selecciona una categoría</option>
                        {selectedMenu?.categories
                            .filter((category) => category.id !== movingCategory?.id)
                            .map((category) => (
                                <option key={category.id} value={category.id}>
                                    {category.name}
                                </option>
                            ))}
                    </select>
                </div>
            </Modal>
        </section>
    )
}
