import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }))
vi.mock('@/src/lib/api/client', () => ({
    apiClient: api,
    isAxiosError: (error: unknown) => Boolean((error as { isAxiosError?: boolean })?.isAxiosError),
}))

const prepare = vi.hoisted(() => ({ prepareMenuPhoto: vi.fn() }))
vi.mock('@/app/(protected)/create-menu/features/menu-import/prepareMenuPhoto', () => ({
    prepareMenuPhoto: prepare.prepareMenuPhoto,
    UnreadablePhotoError: class UnreadablePhotoError extends Error {},
}))

vi.mock('@/src/lib/notifications/notify', () => ({
    notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
    friendlyNotificationError: (_error: unknown, fallback: string) => fallback,
}))

vi.mock('@/store/authStore', () => ({
    useAuthStore: (selector: (state: { user: { businessId: string } }) => unknown) =>
        selector({ user: { businessId: 'business-1' } }),
}))

import {
    draftSummary,
    normalizePriceInput,
    toEditableDraft,
    toImportPayload,
    validateDraft,
} from '@/app/(protected)/create-menu/features/menu-import/menuImportDraft'
import {
    importMenuDraft,
    scanMenuPhotos,
} from '@/app/(protected)/create-menu/features/menu-import/menuImportApi'
import { MenuImportModal } from '@/app/(protected)/create-menu/features/menu-import/MenuImportModal'
import type { ScannedMenuDraft } from '@/app/(protected)/create-menu/features/menu-import/menuImport.types'
import type { Menu } from '@/app/(protected)/create-menu/features/category-management/menu.types'

const scanned: ScannedMenuDraft = {
    categories: [
        {
            name: 'Tacos',
            existingCategoryId: 'category-1',
            products: [
                { name: 'Pastor', description: 'Con piña', price: 25 },
                { name: 'Suadero', description: null, price: null },
            ],
        },
        {
            name: 'Bebidas',
            existingCategoryId: null,
            products: [{ name: 'Jamaica', description: null, price: 32.5 }],
        },
    ],
    warnings: ['MISSING_PRICES'],
}

const menu: Menu = {
    id: 'menu-1',
    name: 'Menú principal',
    description: null,
    isActive: true,
    categories: [
        {
            id: 'category-1',
            menuId: 'menu-1',
            name: 'Tacos',
            description: null,
            isActive: true,
            sortOrder: 0,
            products: [],
        },
    ],
}

describe('menu import draft', () => {
    it('turns the scanned draft into editable rows and back into the payload', () => {
        const editable = toEditableDraft(scanned)
        expect(editable[0]?.products[1]).toMatchObject({
            name: 'Suadero',
            price: '',
            included: true,
        })
        expect(editable[1]?.products[0]?.price).toBe('32.50')

        expect(validateDraft(editable)).toEqual({ 'c0-p1:price': 'Escribe el precio.' })
        expect(draftSummary(editable)).toEqual({ products: 3, missingPrices: 1, categories: 2 })

        editable[0]!.products[1]!.included = false
        expect(validateDraft(editable)).toEqual({})
        expect(toImportPayload(editable)).toEqual({
            categories: [
                {
                    existingCategoryId: 'category-1',
                    name: 'Tacos',
                    products: [{ name: 'Pastor', description: 'Con piña', price: 25 }],
                },
                {
                    existingCategoryId: null,
                    name: 'Bebidas',
                    products: [{ name: 'Jamaica', description: null, price: 32.5 }],
                },
            ],
        })
    })

    it('understands prices written with symbols, thousands separators or decimal commas', () => {
        expect(normalizePriceInput('$1,250.00')).toBe('1250.00')
        expect(normalizePriceInput('45,50')).toBe('45.50')
        expect(normalizePriceInput(' 1,250 ')).toBe('1250')
    })

    it('flags empty category names and invalid prices', () => {
        const editable = toEditableDraft(scanned)
        editable[1]!.name = '  '
        editable[1]!.products[0]!.price = '0'
        expect(validateDraft(editable)).toMatchObject({
            c1: 'Escribe el nombre de la categoría.',
            'c1-p0:price': 'Usa un precio mayor que cero con máximo 2 decimales.',
        })
    })
})

describe('menu import API', () => {
    beforeEach(() => api.post.mockReset())

    it('uploads the photos as multipart with a long timeout', async () => {
        api.post.mockResolvedValueOnce({ data: { draft: scanned } })
        const photo = new Blob(['jpg'], { type: 'image/jpeg' })

        await expect(scanMenuPhotos('business-1', 'menu-1', [photo, photo])).resolves.toEqual(
            scanned,
        )

        const [url, form, config] = api.post.mock.calls[0]!
        expect(url).toBe('/businesses/business-1/menus/menu-1/import/scan')
        expect((form as FormData).getAll('images')).toHaveLength(2)
        expect(config).toMatchObject({ withCredentials: true, timeout: 150_000 })
    })

    it('sends the reviewed draft as JSON', async () => {
        const result = {
            createdCategories: 1,
            reusedCategories: 0,
            createdProducts: 2,
            skippedProducts: 0,
        }
        api.post.mockResolvedValueOnce({ data: { result } })
        const payload = toImportPayload(toEditableDraft(scanned))

        await expect(importMenuDraft('business-1', 'menu-1', payload)).resolves.toEqual(result)
        expect(api.post).toHaveBeenCalledWith(
            '/businesses/business-1/menus/menu-1/import',
            payload,
            expect.objectContaining({ withCredentials: true }),
        )
    })
})

describe('MenuImportModal', () => {
    beforeEach(() => {
        api.post.mockReset()
        prepare.prepareMenuPhoto.mockReset()
        prepare.prepareMenuPhoto.mockImplementation(async () => ({
            blob: new Blob(['jpg'], { type: 'image/jpeg' }),
            previewUrl: 'blob:preview',
        }))
        globalThis.URL.revokeObjectURL = vi.fn()
    })

    function renderModal(onClose = vi.fn()) {
        const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
        render(
            <QueryClientProvider client={queryClient}>
                <MenuImportModal open menu={menu} onClose={onClose} />
            </QueryClientProvider>,
        )
        return onClose
    }

    it('reads the photos, asks for missing prices and saves the reviewed products', async () => {
        const onClose = renderModal()
        api.post.mockResolvedValueOnce({ data: { draft: scanned } }).mockResolvedValueOnce({
            data: {
                result: {
                    createdCategories: 1,
                    reusedCategories: 1,
                    createdProducts: 3,
                    skippedProducts: 0,
                },
            },
        })

        const input = screen.getByTestId('menu-import-file-input')
        fireEvent.change(input, {
            target: { files: [new File(['x'], 'menu.jpg', { type: 'image/jpeg' })] },
        })
        expect(await screen.findByAltText('Página 1 del menú')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: /Leer menú/ }))
        // Primero el resumen de la lectura con los totales reales del borrador.
        expect(await screen.findByText('¡Listo! Leímos tu menú')).toBeInTheDocument()
        expect(screen.getByRole('list', { name: 'Categorías leídas' })).toHaveTextContent('Tacos2')
        fireEvent.click(screen.getByRole('button', { name: 'Revisar productos' }))
        expect(await screen.findByText('Revisa lo que leímos')).toBeInTheDocument()
        expect(screen.getByText('Falta 1 precio')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Agregar 3 productos' }))
        expect(await screen.findByText(/Corrige el campo marcado/)).toBeInTheDocument()
        expect(api.post).toHaveBeenCalledTimes(1)

        fireEvent.change(screen.getByLabelText('Precio de Suadero'), { target: { value: '28' } })
        fireEvent.click(screen.getByRole('button', { name: 'Agregar 3 productos' }))

        // El guardado se cuenta por categoría; se puede saltar al resumen y cerrar con «Listo».
        expect(await screen.findByText('Guardando tu menú')).toBeInTheDocument()
        expect(screen.getByRole('list', { name: 'Categorías guardadas' })).toHaveTextContent(
            /Tacos.*Bebidas/,
        )
        fireEvent.click(await screen.findByRole('button', { name: 'Ver resumen' }))
        expect(await screen.findByText('Menú actualizado')).toBeInTheDocument()
        expect(await screen.findByText(/Ya están en «Menú principal»/)).toBeInTheDocument()
        expect(onClose).not.toHaveBeenCalled()
        fireEvent.click(screen.getByRole('button', { name: 'Listo' }))
        expect(onClose).toHaveBeenCalled()
        expect(api.post).toHaveBeenLastCalledWith(
            '/businesses/business-1/menus/menu-1/import',
            {
                categories: [
                    {
                        existingCategoryId: 'category-1',
                        name: 'Tacos',
                        products: [
                            { name: 'Pastor', description: 'Con piña', price: 25 },
                            { name: 'Suadero', description: null, price: 28 },
                        ],
                    },
                    {
                        existingCategoryId: null,
                        name: 'Bebidas',
                        products: [{ name: 'Jamaica', description: null, price: 32.5 }],
                    },
                ],
            },
            expect.anything(),
        )
    })

    it('lists detected ingredients with the products that use them and saves the checked ones', async () => {
        renderModal()
        const withIngredients: ScannedMenuDraft = {
            ...scanned,
            categories: [
                {
                    name: 'Tacos',
                    existingCategoryId: 'category-1',
                    products: [
                        {
                            name: 'Pastor',
                            description: 'Con piña y cebolla',
                            price: 25,
                            ingredients: ['Piña', 'Cebolla'],
                        },
                        {
                            name: 'Suadero',
                            description: 'Con cebolla',
                            price: 25,
                            ingredients: ['Cebolla'],
                        },
                    ],
                },
            ],
            ingredients: [
                { name: 'Piña', unit: 'G', existingIngredientId: null },
                { name: 'Cebolla', unit: 'G', existingIngredientId: 'ingredient-1' },
            ],
            warnings: [],
        }
        api.post.mockResolvedValueOnce({ data: { draft: withIngredients } }).mockResolvedValueOnce({
            data: {
                result: {
                    createdCategories: 0,
                    reusedCategories: 1,
                    createdProducts: 2,
                    skippedProducts: 0,
                    ingredients: { created: ['Piña'], existing: ['Cebolla'] },
                },
            },
        })

        fireEvent.change(screen.getByTestId('menu-import-file-input'), {
            target: { files: [new File(['x'], 'menu.jpg', { type: 'image/jpeg' })] },
        })
        await screen.findByAltText('Página 1 del menú')
        fireEvent.click(screen.getByRole('button', { name: /Leer menú/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Revisar productos' }))

        const section = await screen.findByRole('region', { name: 'Ingredientes detectados' })
        expect(within(section).getByText('1 por crear · 1 ya en inventario')).toBeInTheDocument()
        expect(within(section).getByText('Pastor y Suadero')).toBeInTheDocument()
        // Si se desmarca un producto, deja de aparecer como quien usa el ingrediente.
        fireEvent.click(screen.getByLabelText('Agregar Suadero'))
        expect(within(section).queryByText('Pastor y Suadero')).not.toBeInTheDocument()
        fireEvent.click(screen.getByLabelText('Agregar Suadero'))

        fireEvent.click(within(section).getByRole('radio', { name: 'piezas' }))
        fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 productos' }))

        expect(await screen.findByText('Guardando tu menú')).toBeInTheDocument()
        expect(api.post).toHaveBeenLastCalledWith(
            '/businesses/business-1/menus/menu-1/import',
            expect.objectContaining({
                ingredients: [
                    { name: 'Piña', unit: 'UNIT' },
                    { name: 'Cebolla', unit: 'G' },
                ],
            }),
            expect.anything(),
        )
        fireEvent.click(await screen.findByRole('button', { name: 'Ver resumen' }))
        expect(await screen.findByText('1 ingrediente creado · 1 ya existía')).toBeInTheDocument()
    })

    it('reviews the extras with price and limits and saves them as global options', async () => {
        renderModal()
        const withExtras: ScannedMenuDraft = {
            ...scanned,
            categories: [
                {
                    name: 'Tacos',
                    existingCategoryId: 'category-1',
                    products: [{ name: 'Pastor', description: null, price: 25 }],
                },
            ],
            extraGroups: [
                {
                    name: 'Extras',
                    existingGroupId: null,
                    existingOptions: [],
                    categories: [0],
                    options: [
                        { name: 'Queso', price: 15 },
                        { name: 'Tocino', price: null },
                    ],
                },
            ],
            warnings: [],
        }
        api.post.mockResolvedValueOnce({ data: { draft: withExtras } }).mockResolvedValueOnce({
            data: {
                result: {
                    createdCategories: 0,
                    reusedCategories: 1,
                    createdProducts: 1,
                    skippedProducts: 0,
                    extraGroups: [
                        {
                            name: 'Extras',
                            status: 'created',
                            options: ['Queso', 'Tocino'],
                            products: ['Pastor'],
                        },
                    ],
                },
            },
        })

        fireEvent.change(screen.getByTestId('menu-import-file-input'), {
            target: { files: [new File(['x'], 'menu.jpg', { type: 'image/jpeg' })] },
        })
        await screen.findByAltText('Página 1 del menú')
        fireEvent.click(screen.getByRole('button', { name: /Leer menú/ }))
        expect(await screen.findByText(/Queso y Tocino/)).toBeInTheDocument()
        fireEvent.click(screen.getByRole('button', { name: 'Revisar productos' }))

        const section = await screen.findByRole('region', { name: 'Extras' })
        expect(
            within(section).getByText('Se crea con 2 extras y se asigna a 1 producto.'),
        ).toBeInTheDocument()
        expect(within(section).getByText('No se leyó el precio')).toBeInTheDocument()

        // Sin precio no se guarda.
        fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 producto' }))
        expect(await screen.findByText(/Corrige el campo marcado/)).toBeInTheDocument()
        expect(api.post).toHaveBeenCalledTimes(1)

        fireEvent.change(within(section).getByLabelText('Precio de Tocino'), {
            target: { value: '20' },
        })
        fireEvent.change(within(section).getByLabelText('Máximo de Queso por pedido'), {
            target: { value: '3' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 producto' }))

        expect(await screen.findByText('Guardando tu menú')).toBeInTheDocument()
        expect(api.post).toHaveBeenLastCalledWith(
            '/businesses/business-1/menus/menu-1/import',
            expect.objectContaining({
                extraGroups: [
                    {
                        name: 'Extras',
                        existingGroupId: null,
                        options: [
                            { name: 'Queso', price: 15, minSelections: 0, maxSelections: 3 },
                            { name: 'Tocino', price: 20, minSelections: 0, maxSelections: 1 },
                        ],
                        products: [{ categoryIndex: 0, productIndex: 0 }],
                    },
                ],
            }),
            expect.anything(),
        )
        fireEvent.click(await screen.findByRole('button', { name: 'Ver resumen' }))
        expect(await screen.findByText('1 grupo creado')).toBeInTheDocument()
        expect(screen.getByText('Opciones globales')).toBeInTheDocument()
    })

    it('says which product failed to save and marks it in the review', async () => {
        renderModal()
        api.post.mockResolvedValueOnce({ data: { draft: scanned } }).mockRejectedValueOnce({
            isAxiosError: true,
            response: {
                status: 400,
                data: {
                    error: {
                        code: 'MENU_IMPORT_INVALID_ITEMS',
                        message: 'Some categories or products are not valid',
                        details: {
                            issues: [
                                {
                                    categoryIndex: 1,
                                    productIndex: 0,
                                    field: 'price',
                                    reason: 'invalid_price',
                                },
                            ],
                        },
                    },
                },
            },
        })

        fireEvent.change(screen.getByTestId('menu-import-file-input'), {
            target: { files: [new File(['x'], 'menu.jpg', { type: 'image/jpeg' })] },
        })
        await screen.findByAltText('Página 1 del menú')
        fireEvent.click(screen.getByRole('button', { name: /Leer menú/ }))
        fireEvent.click(await screen.findByRole('button', { name: 'Revisar productos' }))
        fireEvent.change(await screen.findByLabelText('Precio de Suadero'), {
            target: { value: '28' },
        })
        fireEvent.click(screen.getByRole('button', { name: 'Agregar 3 productos' }))

        const alert = await screen.findByRole('alert')
        expect(within(alert).getByText('No se guardó ningún producto')).toBeInTheDocument()
        expect(
            within(alert).getByText('«Jamaica» en Bebidas: el precio no es válido.'),
        ).toBeInTheDocument()
        expect(screen.getByText('No se pudo guardar')).toBeInTheDocument()

        fireEvent.click(screen.getByRole('button', { name: 'Volver a la revisión' }))
        const price = await screen.findByLabelText('Precio de Jamaica')
        expect(price).toHaveAttribute('aria-invalid', 'true')
        expect(screen.getByText('Corrige lo marcado y vuelve a intentarlo.')).toBeInTheDocument()

        // Al corregirlo, la marca del servidor desaparece.
        fireEvent.change(price, { target: { value: '33' } })
        expect(price).toHaveAttribute('aria-invalid', 'false')
    })

    it('goes back to the photos with a clear message when nothing is found', async () => {
        renderModal()
        api.post.mockRejectedValueOnce({
            isAxiosError: true,
            response: {
                status: 422,
                data: { error: { code: 'MENU_IMPORT_NOTHING_FOUND', message: 'No products' } },
            },
        })

        fireEvent.change(screen.getByTestId('menu-import-file-input'), {
            target: { files: [new File(['x'], 'menu.jpg', { type: 'image/jpeg' })] },
        })
        await screen.findByAltText('Página 1 del menú')
        fireEvent.click(screen.getByRole('button', { name: /Leer menú/ }))

        const alert = await screen.findByRole('alert')
        expect(within(alert).getByText(/No encontramos productos con precio/)).toBeInTheDocument()
    })
})
