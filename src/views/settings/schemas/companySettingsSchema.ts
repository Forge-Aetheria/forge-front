import { z } from 'zod'

import { createPhoneSchema } from '@/utils/phone'
import { normalizeRif, RifValidationError } from '@/utils/rif'

const rifTypes = ['V', 'E', 'J', 'G', 'C'] as const

const requiredText = (message: string) => z.string(message).trim().min(1, message)

const rifSchema = requiredText('El RIF fiscal es obligatorio.').transform((value, ctx) => {
  const docType = rifTypes.find(type => type === value.charAt(0).toUpperCase())

  if (!docType) {
    ctx.addIssue({ code: 'custom', message: 'Ingrese un RIF con prefijo V, E, J, G o C. Ej. J-29889183-1.' })

    return z.NEVER
  }

  try {
    const { docNumber, checkDigit } = normalizeRif(docType, value)

    return checkDigit === null ? `${docType}-${docNumber}` : `${docType}-${docNumber}-${checkDigit}`
  } catch (error) {
    if (!(error instanceof RifValidationError)) throw error

    ctx.addIssue({ code: 'custom', message: error.message })

    return z.NEVER
  }
})

export function createCompanySettingsSchema(initialTelefono?: string | null) {
  return z.object({
    razonSocial: requiredText('La razón social es obligatoria.'),
    nombreComercial: requiredText('El nombre comercial es obligatorio.'),
    rif: rifSchema,
    direccionFiscal: requiredText('La dirección fiscal es obligatoria.'),
    telefonoCorporativo: createPhoneSchema({ required: true, initialValue: initialTelefono }),
    emailFacturacion: requiredText('El correo de facturación es obligatorio.')
      .max(255, 'El correo de facturación no puede superar los 255 caracteres.')
      .pipe(z.email('Ingrese un correo de facturación válido.')),
    monedaBase: z.enum(['USD', 'VES'], 'Seleccione una moneda base válida.'),
    logoUrl: z.string().default('')
  })
}

export type CompanySettingsFormValues = z.output<ReturnType<typeof createCompanySettingsSchema>>
