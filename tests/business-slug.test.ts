import { describe, expect, it } from 'vitest'
import { businessProfileSchema } from '@/app/(protected)/create-menu/features/business-profile/businessProfile.schema'
import {
    normalizeSlugInput,
    suggestSlug,
} from '@/app/(protected)/create-menu/features/business-profile/businessSlug'
import { defaultBusinessProfileValues } from '@/app/(protected)/create-menu/features/business-profile/useBusinessProfileForm'

const base = {
    businessName: 'Tacos Don Pepe',
    slug: 'tacos-don-pepe',
    location: '',
    description: '',
    businessHours: {
        days: [{ key: 'mon' as const, label: 'Lun', enabled: true }],
        openTime: '09:00',
        closeTime: '18:00',
    },
    coordinates: null,
}
const slugError = (slug: string) =>
    businessProfileSchema
        .safeParse({ ...base, slug })
        .error?.issues.find((issue) => issue.path[0] === 'slug')?.message

describe('URL del negocio en el formulario', () => {
    it.each([
        ['', 'Escribe una URL para tu negocio.'],
        ['taco', 'Usa al menos 5 caracteres.'],
        ['tacos_pepe', 'Usa solo minúsculas'],
        ['tacos pepe', 'Usa solo minúsculas'],
        ['Tacos-Pepe', 'Usa solo minúsculas'],
        ['tacos-pepe-', 'Usa solo minúsculas'],
        ['dashboard', 'reservada'],
        ['pedilo-soporte', 'reservada'],
    ])('rechaza %j', (slug, message) => {
        expect(slugError(slug)).toContain(message)
    })

    it('acepta una URL normal', () => {
        expect(slugError('tacos-don-pepe')).toBeUndefined()
    })

    it('corrige al escribir: minúsculas, sin acentos, espacios y "_" a guiones', () => {
        expect(normalizeSlugInput('Tacos Don_Pepé')).toBe('tacos-don-pepe')
        expect(normalizeSlugInput('  La  Esquina!!')).toBe('la-esquina')
        expect(normalizeSlugInput('tacos-')).toBe('tacos-')
        expect(normalizeSlugInput('a'.repeat(60))).toHaveLength(40)
    })
})

describe('nombre del negocio en el formulario', () => {
    const nameError = (businessName: string) =>
        businessProfileSchema
            .safeParse({ ...base, businessName })
            .error?.issues.find((issue) => issue.path[0] === 'businessName')?.message

    it('pide lo mismo que el servidor', () => {
        expect(nameError('Taco')).toBe('Usa al menos 5 caracteres.')
        expect(nameError('!!!!!')).toBe('Incluye letras o números.')
        expect(nameError('Tacos‮orueg')).toContain('invisibles')
        expect(nameError('Cocina 👨‍🍳 Ana')).toBeUndefined()
    })
})

describe('formulario nuevo', () => {
    it('empieza vacío: nadie guarda la URL o los textos del ejemplo sin querer', () => {
        expect(defaultBusinessProfileValues).toMatchObject({
            businessName: '',
            slug: '',
            location: '',
            description: '',
        })
    })

    it('sugiere la URL a partir del nombre', () => {
        expect(suggestSlug('Taquería El Güero')).toBe('taqueria-el-guero')
        expect(suggestSlug('Sushi 24/7 ')).toBe('sushi-247')
        expect(suggestSlug('!!!')).toBe('')
    })
})
