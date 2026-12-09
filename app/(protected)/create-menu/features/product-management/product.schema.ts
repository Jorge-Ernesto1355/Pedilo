import { z } from 'zod'
import { PRODUCT_DESCRIPTION_MAX_LENGTH, PRODUCT_NAME_MAX_LENGTH } from '../../description-limits'

export const productSchema = z.object({
    name: z
        .string()
        .trim()
        .min(1, 'Escribe el nombre del producto.')
        .max(PRODUCT_NAME_MAX_LENGTH, `Usa ${PRODUCT_NAME_MAX_LENGTH} caracteres o menos.`),
    description: z
        .string()
        .trim()
        .max(
            PRODUCT_DESCRIPTION_MAX_LENGTH,
            `Usa ${PRODUCT_DESCRIPTION_MAX_LENGTH} caracteres o menos.`,
        ),
    price: z
        .string()
        .trim()
        .min(1, 'Escribe el precio base.')
        .refine(
            (value) => /^\d+(\.\d{1,2})?$/.test(value) && Number(value) > 0,
            'Usa un precio mayor que cero con máximo 2 decimales.',
        ),
    /** Desechable propio para llevar: vacío = el de su categoría; 0 = este no cobra. */
    packagingPrice: z
        .string()
        .trim()
        .refine(
            (value) => value === '' || /^\d{1,5}(\.\d{1,2})?$/.test(value),
            'Usa un monto como 5 o 7.50, o déjalo vacío.',
        )
        .optional(),
    image: z
        .custom<File | null>(
            (value) => value === null || (typeof File !== 'undefined' && value instanceof File),
            'Selecciona una imagen válida.',
        )
        .optional(),
})

export type ProductFormValues = z.infer<typeof productSchema>
