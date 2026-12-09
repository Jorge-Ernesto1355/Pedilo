import { z } from 'zod'
import { locationCoordinatesSchema } from '../business-location/location.schema'
import { BUSINESS_DESCRIPTION_MAX_LENGTH } from '../../description-limits'
import {
    BUSINESS_SLUG_MAX_LENGTH,
    BUSINESS_SLUG_MIN_LENGTH,
    BUSINESS_SLUG_PATTERN,
    HIDDEN_CHARACTERS,
    HIDDEN_CHARACTERS_EXCEPT_NEWLINE,
    isReservedBusinessSlug,
} from './businessSlug'

const HIDDEN_MESSAGE = 'Quita los caracteres especiales o invisibles.'

const businessDaySchema = z.object({
    key: z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']),
    label: z.string(),
    enabled: z.boolean(),
})

const businessHoursSchema = z
    .object({
        days: z.array(businessDaySchema).min(1, 'Selecciona al menos un día.'),
        openTime: z.string().min(1, 'Selecciona la hora de apertura.'),
        closeTime: z.string().min(1, 'Selecciona la hora de cierre.'),
    })
    .superRefine((hours, context) => {
        if (hours.openTime >= hours.closeTime)
            context.addIssue({
                code: z.ZodIssueCode.custom,
                path: ['closeTime'],
                message: 'La hora de cierre debe ser posterior.',
            })
    })

export const businessProfileSchema = z.object({
    // Mismos límites que el servidor (antes aquí bastaba 1 carácter y allá pedía 5).
    businessName: z
        .string()
        .trim()
        .min(1, 'Escribe el nombre de tu negocio.')
        .min(5, 'Usa al menos 5 caracteres.')
        .max(40, 'Usa 40 caracteres o menos.')
        .refine((value) => !HIDDEN_CHARACTERS.test(value), HIDDEN_MESSAGE)
        .refine((value) => /[\p{L}\p{N}]/u.test(value), 'Incluye letras o números.'),
    slug: z
        .string()
        .trim()
        .min(1, 'Escribe una URL para tu negocio.')
        .min(BUSINESS_SLUG_MIN_LENGTH, `Usa al menos ${BUSINESS_SLUG_MIN_LENGTH} caracteres.`)
        .max(BUSINESS_SLUG_MAX_LENGTH, `Usa ${BUSINESS_SLUG_MAX_LENGTH} caracteres o menos.`)
        .regex(
            BUSINESS_SLUG_PATTERN,
            'Usa solo minúsculas, números y guiones entre palabras (sin espacios ni "_").',
        )
        .refine(
            (value) => !isReservedBusinessSlug(value),
            'Esa URL está reservada por Pedilo. Prueba con otra.',
        ),
    location: z
        .string()
        .trim()
        .max(100, 'Usa 100 caracteres o menos.')
        .refine((value) => !HIDDEN_CHARACTERS.test(value), HIDDEN_MESSAGE),
    description: z
        .string()
        .trim()
        .max(
            BUSINESS_DESCRIPTION_MAX_LENGTH,
            `Usa ${BUSINESS_DESCRIPTION_MAX_LENGTH} caracteres o menos.`,
        )
        .refine((value) => !HIDDEN_CHARACTERS_EXCEPT_NEWLINE.test(value), HIDDEN_MESSAGE),
    businessHours: businessHoursSchema,
    coordinates: locationCoordinatesSchema.nullable(),
})

export type BusinessProfileValues = z.infer<typeof businessProfileSchema>
