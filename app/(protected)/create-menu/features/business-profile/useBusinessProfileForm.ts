'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { businessProfileSchema, type BusinessProfileValues } from './businessProfile.schema'

// Vacío: los ejemplos van como placeholder. Antes eran valores reales y quien no tocaba la URL
// creaba su negocio en "la-esquina" (y un negocio sin descripción se llenaba con la del ejemplo).
export const defaultBusinessProfileValues: BusinessProfileValues = {
    businessName: '',
    slug: '',
    location: '',
    description: '',
    businessHours: {
        days: [
            { key: 'mon', label: 'Lun', enabled: true },
            { key: 'tue', label: 'Mar', enabled: true },
            { key: 'wed', label: 'Mié', enabled: true },
            { key: 'thu', label: 'Jue', enabled: true },
            { key: 'fri', label: 'Vie', enabled: true },
            { key: 'sat', label: 'Sáb', enabled: true },
            { key: 'sun', label: 'Dom', enabled: false },
        ],
        openTime: '09:00',
        closeTime: '19:00',
    },
    coordinates: null,
}

export function useBusinessProfileForm() {
    return useForm<BusinessProfileValues>({
        resolver: zodResolver(businessProfileSchema),
        mode: 'onChange',
        defaultValues: defaultBusinessProfileValues,
    })
}
