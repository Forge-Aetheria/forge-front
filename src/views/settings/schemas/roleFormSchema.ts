import { z } from 'zod'

import { MAX_IAM_ARRAY_SIZE, rolePermissionsLimitWarning } from '@/utils/iamInputLimits'

export const roleFormSchema = z.object({
  name: z
    .string('El nombre del rol es obligatorio.')
    .trim()
    .min(1, 'El nombre del rol es obligatorio.')
    .max(100, 'El nombre del rol no puede superar los 100 caracteres.'),
  description: z
    .string('Ingrese una descripción válida.')
    .trim()
    .max(500, 'La descripción no puede superar los 500 caracteres.')
    .optional(),
  permissionIds: z
    .array(z.uuid('Seleccione permisos válidos.'), 'Seleccione permisos válidos.')
    .max(MAX_IAM_ARRAY_SIZE, rolePermissionsLimitWarning())
})

export type RoleFormValues = z.infer<typeof roleFormSchema>
