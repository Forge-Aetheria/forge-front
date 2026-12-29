import { z } from 'zod'

import { MAX_IAM_ARRAY_SIZE, userRolesLimitWarning } from '@/utils/iamInputLimits'
import { createPhoneSchema, isPhoneUnchanged, phoneSchema, VE_PHONE_ERROR } from '@/utils/phone'

const iamPhoneInput = (initialValue?: string | null) =>
  z.string(VE_PHONE_ERROR).trim().optional().refine(
    value => !value || value.length <= 30 || isPhoneUnchanged(value, initialValue),
    'El teléfono no puede superar los 30 caracteres.'
  )

const userProfileSchema = z.object({
  nombre: z
    .string('El nombre es obligatorio.')
    .trim()
    .min(1, 'El nombre es obligatorio.')
    .max(150, 'El nombre no puede superar los 150 caracteres.'),
  telefono: iamPhoneInput().pipe(phoneSchema),
  estado: z.enum(['ACTIVO', 'INACTIVO', 'INVITADO'], 'Seleccione un estado válido.').default('ACTIVO')
})

export const createUserFormSchema = userProfileSchema.extend({
  email: z
    .string('El correo electrónico es obligatorio.')
    .trim()
    .min(1, 'El correo electrónico es obligatorio.')
    .max(255, 'El correo electrónico no puede superar los 255 caracteres.')
    .pipe(z.email('Ingrese un correo electrónico válido.')),
  initialRoleId: z.uuid('Seleccione un rol inicial válido.')
})

export const editUserFormSchema = userProfileSchema.extend({
  roleIds: z
    .array(z.uuid('Seleccione roles válidos.'), 'Seleccione roles válidos.')
    .max(MAX_IAM_ARRAY_SIZE, userRolesLimitWarning())
})

export function createEditUserFormSchema(initialTelefono?: string | null) {
  return editUserFormSchema.extend({
    telefono: iamPhoneInput(initialTelefono).pipe(createPhoneSchema({ initialValue: initialTelefono }))
  })
}

export type CreateUserFormValues = z.infer<typeof createUserFormSchema>
export type EditUserFormValues = z.infer<typeof editUserFormSchema>
