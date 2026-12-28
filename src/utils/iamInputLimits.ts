// Keep this in sync with the backend IAM @ArrayMaxSize limit in TICK-115.
export const MAX_IAM_ARRAY_SIZE = 500

export const exceedsIamArrayLimit = (count: number): boolean => count > MAX_IAM_ARRAY_SIZE

export const rolePermissionsLimitWarning = (): string => `No puede seleccionar más de ${MAX_IAM_ARRAY_SIZE} permisos.`

export const userRolesLimitWarning = (): string => `No puede asignar más de ${MAX_IAM_ARRAY_SIZE} roles.`
