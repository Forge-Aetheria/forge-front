import { z } from 'zod'

const DECIMAL_UP_TO_4_REGEX = /^\d+(\.\d{1,4})?$/

export const bcvManualRateSchema = z.object({
  manualRate: z
    .string()
    .trim()
    .min(1, 'La tasa manual es obligatoria.')
    .regex(DECIMAL_UP_TO_4_REGEX, 'Ingrese un número válido con máximo 4 decimales.')
    .refine(val => Number(val) > 0, 'La tasa debe ser mayor a cero.'),
  motivo: z
    .string()
    .trim()
    .min(1, 'El motivo del ajuste es obligatorio.')
    .min(3, 'El motivo debe tener al menos 3 caracteres.')
})

export type BcvManualRateFormValues = z.infer<typeof bcvManualRateSchema>
