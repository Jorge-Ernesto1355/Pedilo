import { useState, type ReactNode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Recetas globales: se buscan junto a los ingredientes, se ligan a productos y se crean en
// Inventario con sus productos asignados.

const inventoryApi = vi.hoisted(() => ({
    listIngredients: vi.fn(),
    listRecipeTemplates: vi.fn(),
    createRecipeTemplate: vi.fn(),
    updateRecipeTemplate: vi.fn(),
    deleteRecipeTemplate: vi.fn(),
}))
vi.mock('@/app/(protected)/dashboard/inventory/inventoryApi', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    ...inventoryApi,
}))
const productApi = vi.hoisted(() => ({ getProducts: vi.fn() }))
vi.mock(
    '@/app/(protected)/create-menu/features/product-management/productApi',
    async (importOriginal) => ({ ...(await importOriginal<object>()), ...productApi }),
)
vi.mock('@/src/lib/notifications/notify', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

import { useAuthStore } from '@/store/authStore'
import { ApiError } from '@/app/auth/lib/client/api-error'
import { effectiveRecipeLines } from '@/app/(protected)/dashboard/inventory/useInventory'
import {
    RecipeLinesEditor,
    templateSizeLabel,
    type RecipeLine,
} from '@/app/(protected)/dashboard/inventory/components/RecipeLinesEditor'
import { RecipeTemplateModal } from '@/app/(protected)/dashboard/inventory/components/RecipeTemplateModal'
import type {
    Ingredient,
    RecipeTemplate,
} from '@/app/(protected)/dashboard/inventory/inventory.types'

const ingredient = (id: string, name: string) =>
    ({ id, name, unit: 'G', stock: 1000 }) as unknown as Ingredient
const line = (ingredientId: string, ingredientName: string, quantity: number) => ({
    ingredientId,
    ingredientName,
    unit: 'G' as const,
    quantity,
})
const baseGordita: RecipeTemplate = {
    id: 't1',
    name: 'Base gordita',
    lines: [line('masa', 'Masa', 80), line('manteca', 'Manteca', 5)],
    productIds: [],
    createdAt: '2026-12-04T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
}

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

beforeEach(() => {
    vi.clearAllMocks()
    // jsdom no implementa scrollIntoView; el buscador lo usa para mantenerse a la vista.
    Element.prototype.scrollIntoView = vi.fn()
    useAuthStore.setState({
        user: { id: 'u1', name: 'Dueña', email: 'd@pedilo.test', businessId: 'b1' },
    } as never)
    inventoryApi.listIngredients.mockResolvedValue({
        ingredients: [
            ingredient('masa', 'Masa'),
            ingredient('manteca', 'Manteca'),
            ingredient('queso', 'Queso'),
        ],
        counts: { OK: 3, LOW: 0, CRITICAL: 0, OUT: 0 },
    })
    inventoryApi.listRecipeTemplates.mockResolvedValue([baseGordita])
    productApi.getProducts.mockResolvedValue([
        { id: 'p1', name: 'Gordita de chicharrón', categoryName: 'Gorditas', type: 'PRODUCT' },
        { id: 'p2', name: 'Gordita de queso', categoryName: 'Gorditas', type: 'PRODUCT' },
        { id: 'c1', name: 'Combo familiar', categoryName: 'Combos', type: 'COMBO' },
    ])
})

describe('receta efectiva de un producto', () => {
    it('suma recetas globales y la receta propia manda', () => {
        expect(
            effectiveRecipeLines({
                lines: [line('queso', 'Queso', 40), line('manteca', 'Manteca', 2)],
                templates: [
                    { id: 't1', name: 'Base', lines: baseGordita.lines },
                    { id: 't2', name: 'Extra', lines: [line('masa', 'Masa', 20)] },
                ],
            }).map((item) => [item.ingredientName, item.quantity]),
        ).toEqual([
            ['Masa', 100],
            ['Manteca', 2],
            ['Queso', 40],
        ])
        expect(effectiveRecipeLines(undefined)).toEqual([])
    })

    it('etiqueta de tamaño', () => {
        expect(templateSizeLabel(1)).toBe('Tiene 1 ingrediente')
        expect(templateSizeLabel(7)).toBe('Tiene 7 ingredientes')
    })
})

function Editor({ onTemplates }: { onTemplates: (ids: string[]) => void }) {
    const [lines, setLines] = useState<RecipeLine[]>([])
    const [templateIds, setTemplateIds] = useState<string[]>([])
    return (
        <RecipeLinesEditor
            lines={lines}
            onChange={setLines}
            templates={{
                selectedIds: templateIds,
                onChange: (next) => {
                    setTemplateIds(next)
                    onTemplates(next)
                },
            }}
        />
    )
}

describe('buscador de ingredientes con recetas', () => {
    it('muestra la receta con "Tiene N ingredientes" y al elegirla queda ligada', async () => {
        const onTemplates = vi.fn()
        render(<Editor onTemplates={onTemplates} />, { wrapper })
        const search = await screen.findByRole('combobox', { name: 'Buscar ingrediente o receta' })
        fireEvent.change(search, { target: { value: 'base' } })

        const option = await screen.findByTestId('recipe-template-option')
        expect(option).toHaveTextContent('Base gordita')
        expect(option).toHaveTextContent('Tiene 2 ingredientes')
        fireEvent.click(option)

        expect(onTemplates).toHaveBeenLastCalledWith(['t1'])
        const chip = screen.getByTestId('recipe-template-chip')
        expect(chip).toHaveTextContent('Base gordita')
        expect(chip).toHaveTextContent('Masa, Manteca')
        // Ya ligada, no vuelve a aparecer en la búsqueda.
        fireEvent.change(search, { target: { value: 'base' } })
        expect(screen.queryByTestId('recipe-template-option')).toBeNull()

        fireEvent.click(within(chip).getByRole('button', { name: 'Quitar la receta Base gordita' }))
        expect(onTemplates).toHaveBeenLastCalledWith([])
    })

    it('sin la opción de recetas busca solo ingredientes', async () => {
        render(<RecipeLinesEditor lines={[]} onChange={vi.fn()} />, { wrapper })
        const search = await screen.findByRole('combobox', { name: 'Buscar ingrediente' })
        fireEvent.focus(search)
        expect(screen.queryByTestId('recipe-template-option')).toBeNull()
        expect(inventoryApi.listRecipeTemplates).not.toHaveBeenCalled()
    })
})

describe('modal de receta global', () => {
    it('crea la receta con ingredientes y productos (sin combos)', async () => {
        inventoryApi.createRecipeTemplate.mockResolvedValue({ ...baseGordita, productIds: ['p2'] })
        const onClose = vi.fn()
        render(<RecipeTemplateModal open template={null} onClose={onClose} />, { wrapper })

        fireEvent.change(screen.getByTestId('recipe-template-name'), {
            target: { value: ' Base gordita ' },
        })
        const search = await screen.findByRole('combobox', { name: 'Buscar ingrediente' })
        fireEvent.change(search, { target: { value: 'masa' } })
        fireEvent.click(await screen.findByRole('option', { name: /Masa/ }))
        fireEvent.change(screen.getByLabelText('Cantidad de Masa'), { target: { value: '80' } })

        const products = await screen.findAllByTestId('recipe-template-product')
        expect(products.map((item) => item.dataset.product)).toEqual([
            'Gordita de chicharrón',
            'Gordita de queso',
        ])
        fireEvent.click(within(products[1]!).getByRole('checkbox'))
        expect(screen.getByTestId('recipe-template-selected-count')).toHaveTextContent(
            '1 seleccionado',
        )

        fireEvent.click(screen.getByTestId('recipe-template-save'))
        await waitFor(() => expect(onClose).toHaveBeenCalled())
        expect(inventoryApi.createRecipeTemplate).toHaveBeenCalledWith('b1', {
            name: 'Base gordita',
            lines: [{ ingredientId: 'masa', quantity: 80 }],
            productIds: ['p2'],
        })
    })

    it('pide nombre e ingredientes, y avisa si el nombre ya existe', async () => {
        inventoryApi.createRecipeTemplate.mockRejectedValue(
            new ApiError({ message: 'exists', status: 409 }),
        )
        render(<RecipeTemplateModal open template={null} onClose={vi.fn()} />, { wrapper })
        await screen.findByRole('combobox', { name: 'Buscar ingrediente' })

        fireEvent.click(screen.getByTestId('recipe-template-save'))
        expect(screen.getByText('Ponle un nombre a la receta.')).toBeInTheDocument()

        fireEvent.change(screen.getByTestId('recipe-template-name'), {
            target: { value: 'Base gordita' },
        })
        fireEvent.click(screen.getByTestId('recipe-template-save'))
        expect(screen.getByRole('alert')).toHaveTextContent('Agrega al menos un ingrediente')
        expect(inventoryApi.createRecipeTemplate).not.toHaveBeenCalled()

        fireEvent.change(screen.getByRole('combobox', { name: 'Buscar ingrediente' }), {
            target: { value: 'queso' },
        })
        fireEvent.click(await screen.findByRole('option', { name: /Queso/ }))
        fireEvent.change(screen.getByLabelText('Cantidad de Queso'), { target: { value: '30' } })
        fireEvent.click(screen.getByTestId('recipe-template-save'))
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'Ya tienes una receta con ese nombre.',
        )
    })

    it('al editar guarda cambios y confirma antes de eliminar', async () => {
        const linked = { ...baseGordita, productIds: ['p1', 'p2'] }
        inventoryApi.deleteRecipeTemplate.mockResolvedValue(undefined)
        const onClose = vi.fn()
        render(<RecipeTemplateModal open template={linked} onClose={onClose} />, { wrapper })

        fireEvent.click(screen.getByTestId('recipe-template-delete'))
        expect(screen.getByTestId('recipe-template-delete-confirm')).toHaveTextContent(
            'Sus 2 productos dejarán de descontar estos ingredientes.',
        )
        expect(inventoryApi.deleteRecipeTemplate).not.toHaveBeenCalled()
        fireEvent.click(screen.getByTestId('recipe-template-delete-confirm-button'))
        await waitFor(() => expect(onClose).toHaveBeenCalled())
        expect(inventoryApi.deleteRecipeTemplate).toHaveBeenCalledWith('b1', 't1')
    })
})
