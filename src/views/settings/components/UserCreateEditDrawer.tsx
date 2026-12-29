'use client'

import React, { useEffect, useMemo, useState } from 'react'

import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'

import Drawer from '@mui/material/Drawer'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Alert from '@mui/material/Alert'
import Autocomplete from '@mui/material/Autocomplete'
import Checkbox from '@mui/material/Checkbox'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogActions from '@mui/material/DialogActions'
import FormControlLabel from '@mui/material/FormControlLabel'

import { createEditUserFormSchema, createUserFormSchema } from '../schemas/userFormSchema'
import PhoneInput from '@/components/PhoneInput'
import type { ErpRole, ErpUser, UserAccountStatus } from '@/types/settingsTypes'
import { settingsService } from '@/services/settingsService'
import { translateApiError } from '@/utils/apiErrorTranslator'
import { exceedsIamArrayLimit, userRolesLimitWarning } from '@/utils/iamInputLimits'
import { diffRoleIds, summarizeRemovedRoles, validateRoleIds } from '@/utils/roleSet'

export interface UserSaveData {
  nombre: string
  email: string
  telefono?: string
  roleIds: string[]
  initialRoleId?: string
  estado: UserAccountStatus
}

interface Props {
  open: boolean
  isAdmin?: boolean
  currentUserId?: string
  canAssignRoles?: boolean
  onClose: () => void
  userToEdit: ErpUser | null
  onSave: (data: UserSaveData) => Promise<void>
}

const createDrawerFormSchema = (initialTelefono?: string) =>
  z.discriminatedUnion('mode', [
    createUserFormSchema.extend({ mode: z.literal('create') }),
    createEditUserFormSchema(initialTelefono).extend({ mode: z.literal('edit') })
  ])

type DrawerFormSchema = ReturnType<typeof createDrawerFormSchema>

const createDefaults = {
  mode: 'create',
  nombre: '',
  email: '',
  telefono: '',
  initialRoleId: '',
  estado: 'ACTIVO'
} as const

const mapAssignableRole = (role: {
  id: string
  name: string
  description?: string | null
  isSystem?: boolean | null
}): ErpRole => ({
  id: role.id,
  name: role.name,
  description: role.description ?? undefined,
  isSystem: Boolean(role.isSystem)
})

export const UserCreateEditDrawer: React.FC<Props> = ({
  open,
  currentUserId,
  canAssignRoles = true,
  onClose,
  userToEdit,
  onSave
}) => {
  const initialTelefono = userToEdit?.telefono
  const drawerFormSchema = useMemo(() => createDrawerFormSchema(initialTelefono), [initialTelefono])

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<z.input<DrawerFormSchema>, unknown, z.output<DrawerFormSchema>>({
    resolver: zodResolver(drawerFormSchema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    defaultValues: createDefaults
  })

  const [formError, setFormError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [selfEditConfirmed, setSelfEditConfirmed] = useState(false)
  const [pendingZeroRole, setPendingZeroRole] = useState<UserSaveData | null>(null)
  const [roleOptions, setRoleOptions] = useState<ErpRole[]>([])
  const [rolesLoading, setRolesLoading] = useState(false)
  const [rolesError, setRolesError] = useState('')

  useEffect(() => {
    if (!open) return

    let active = true

    setRolesLoading(true)
    setRolesError('')

    settingsService
      .getAssignableRoles()
      .then(roles => {
        if (active) {
          setRoleOptions(roles.map(mapAssignableRole))
        }
      })
      .catch(() => {
        if (active) {
          setRolesError('No se pudieron cargar los roles disponibles del tenant.')
        }
      })
      .finally(() => {
        if (active) {
          setRolesLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [open])

  useEffect(() => {
    reset(userToEdit ? {
      mode: 'edit',
      nombre: userToEdit.nombre,
      telefono: userToEdit.telefono ?? '',
      roleIds: userToEdit.roles.map(role => role.id),
      estado: userToEdit.estado
    } : createDefaults)
    setFormError('')
    setSelfEditConfirmed(false)
    setPendingZeroRole(null)
  }, [userToEdit, open, reset])

  const roleOptionsWithAssigned = useMemo(() => {
    const byId = new Map(roleOptions.map(role => [role.id, role]))

    for (const role of userToEdit?.roles ?? []) {
      if (!byId.has(role.id)) {
        byId.set(role.id, role)
      }
    }

    return [...byId.values()].sort((left, right) => left.name.localeCompare(right.name))
  }, [roleOptions, userToEdit])

  const selectedRoleIds = useWatch({ control, name: 'roleIds' }) ?? []
  const overRoleLimit = exceedsIamArrayLimit(selectedRoleIds.length)
  const roleIdError = 'roleIds' in errors ? errors.roleIds?.find?.(error => error?.message)?.message : undefined
  const isSelfEdit = Boolean(userToEdit && currentUserId && userToEdit.id === currentUserId)

  const rolesChanged = userToEdit
    ? (() => {
        const diff = diffRoleIds(
          userToEdit.roles.map(role => role.id),
          selectedRoleIds
        )

        return diff.toAssign.length > 0 || diff.toRevoke.length > 0
      })()
    : false

  const requiresSelfConfirmation = isSelfEdit && rolesChanged && !selfEditConfirmed

  const performSave = async (data: UserSaveData) => {
    setSubmitting(true)
    setFormError('')

    try {
      await onSave(data)
      onClose()
    } catch (err: unknown) {
      setFormError(translateApiError(err, 'Error al guardar el usuario.'))
    } finally {
      setSubmitting(false)
    }
  }

  const removedRoles = userToEdit ? summarizeRemovedRoles(userToEdit.roles, []) : []
  const roleEditorDisabled = !canAssignRoles || submitting || rolesLoading

  const submitUser = async (values: z.output<DrawerFormSchema>) => {
    if (roleEditorDisabled || overRoleLimit) return

    setFormError('')

    if (requiresSelfConfirmation) {
      setFormError('Confirme que desea modificar sus propios roles antes de guardar.')

      return
    }

    const data: UserSaveData = {
      nombre: values.nombre,
      email: (values.mode === 'create' ? values.email : userToEdit?.email ?? '').trim().toLowerCase(),
      telefono: values.telefono || undefined,
      roleIds: values.mode === 'edit' ? values.roleIds : [values.initialRoleId],
      ...(values.mode === 'create' && { initialRoleId: values.initialRoleId }),
      estado: values.estado
    }

    if (userToEdit) {
      const validation = validateRoleIds(
        data.roleIds,
        roleOptionsWithAssigned.map(role => ({ id: role.id }))
      )

      if (!validation.valid) {
        setFormError(`Rol(es) no disponible(s) en el tenant: ${validation.invalid.join(', ')}`)

        return
      }

      if (data.roleIds.length === 0 && userToEdit.roles.length > 0) {
        setPendingZeroRole(data)

        return
      }
    }

    await performSave(data)
  }

  return (
    <>
      <Drawer
        anchor='right'
        open={open}
        onClose={submitting ? undefined : onClose}
        PaperProps={{
          sx: {
            width: { xs: '100%', sm: 460 },
            backgroundColor: '#FFFFFF',
            borderLeft: '1px solid #E6E4F0'
          }
        }}
      >
        <div className='flex flex-col h-full'>
          {/* Header */}
          <div className='p-5 bg-[#FAFAFC] border-b border-[#E6E4F0] flex items-center justify-between'>
            <div className='flex items-center gap-3'>
              <div className='w-10 h-10 rounded-full bg-[#F0EEF9] text-[#6C5CE7] flex items-center justify-center font-bold'>
                <i className={userToEdit ? 'tabler-user-edit text-lg' : 'tabler-user-plus text-lg'} />
              </div>
              <div>
                <Typography variant='h6' className='font-bold text-[#1E1B2E]'>
                  {userToEdit ? 'Editar Usuario' : 'Nuevo Usuario ERP'}
                </Typography>
                <span className='text-xs text-[#6B7280]'>
                  {userToEdit
                    ? 'Modifique los datos y roles del usuario'
                    : 'Invite al usuario y asígnele un rol en el sistema'}
                </span>
              </div>
            </div>
            <IconButton aria-label='Cerrar' onClick={onClose} size='small' disabled={submitting}>
              <i className='tabler-x text-lg text-[#6B7280]' />
            </IconButton>
          </div>

          {/* Body Form */}
          <form noValidate onSubmit={handleSubmit(submitUser)} className='p-6 flex-1 overflow-y-auto flex flex-col gap-4'>
            {formError && (
              <Alert severity='error' variant='standard' onClose={() => setFormError('')} sx={{ borderRadius: '12px' }}>
                {formError}
              </Alert>
            )}

            {isSelfEdit && (
              <Alert severity='warning' variant='standard' sx={{ borderRadius: '12px' }}>
                Está editando su propia cuenta. Verifique los roles antes de guardar.
                {rolesChanged && (
                  <FormControlLabel
                    className='mt-2 block'
                    control={
                      <Checkbox
                        size='small'
                        checked={selfEditConfirmed}
                        onChange={event => setSelfEditConfirmed(event.target.checked)}
                        disabled={submitting}
                      />
                    }
                    label='Confirmo modificar mis propios roles'
                  />
                )}
              </Alert>
            )}

            <Controller
              name='nombre'
              control={control}
              render={({ field: { ref, ...field }, fieldState: { error } }) => (
                <TextField
                  {...field}
                  inputRef={ref}
                  size='small'
                  label='Nombre Completo'
                  placeholder='Ej. María Alejandra Contreras'
                  error={Boolean(error)}
                  helperText={error?.message}
                  disabled={submitting}
                  fullWidth
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                />
              )}
            />

            {userToEdit ? (
              <TextField
                size='small'
                label='Correo Electrónico (Acceso)'
                value={userToEdit.email}
                disabled
                fullWidth
                helperText='El correo no se puede modificar'
                sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#F4F3F8' } }}
              />
            ) : (
              <Controller
                name='email'
                control={control}
                render={({ field: { ref, ...field }, fieldState: { error } }) => (
                  <TextField
                    {...field}
                    inputRef={ref}
                    size='small'
                    label='Correo Electrónico (Acceso)'
                    placeholder='usuario@empresa.com'
                    type='email'
                    disabled={submitting}
                    fullWidth
                    error={Boolean(error)}
                    helperText={error?.message ?? 'Se utilizará para iniciar sesión'}
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                  />
                )}
              />
            )}

            <Controller
              name='telefono'
              control={control}
              render={({ field: { ref, ...field }, fieldState: { error } }) => (
                <PhoneInput
                  {...field}
                  mode='VE'
                  value={field.value ?? ''}
                  inputRef={ref}
                  size='small'
                  label='Teléfono (Opcional)'
                  error={Boolean(error)}
                  helperText={error?.message}
                  disabled={submitting}
                  fullWidth
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                />
              )}
            />

            {userToEdit ? (
              <>
                <Controller
                  name='roleIds'
                  control={control}
                  render={({ field, fieldState: { error } }) => {
                    const selectedRoles = roleOptionsWithAssigned.filter(role => selectedRoleIds.includes(role.id))
                    const rolesMessage = (overRoleLimit && userRolesLimitWarning()) || roleIdError || error?.message || rolesError

                    return (
                      <Autocomplete
                        multiple
                        size='small'
                        disableCloseOnSelect
                        options={roleOptionsWithAssigned}
                        value={selectedRoles}
                        onChange={(_event, value) => {
                          field.onChange(value.map(role => role.id))
                          setSelfEditConfirmed(false)
                        }}
                        onBlur={field.onBlur}
                        getOptionLabel={role => role.name}
                        isOptionEqualToValue={(option, value) => option.id === value.id}
                        disabled={roleEditorDisabled}
                        noOptionsText='No hay roles disponibles'
                        renderInput={params => (
                          <TextField
                            {...params}
                            inputRef={field.ref}
                            label='Roles en el ERP'
                            placeholder={selectedRoles.length === 0 ? 'Sin rol asignado' : 'Agregar rol'}
                            error={Boolean(rolesMessage)}
                            helperText={
                              rolesMessage ||
                              (!canAssignRoles
                                ? 'No tiene permiso para gestionar roles; solo lectura.'
                                : rolesLoading
                                  ? 'Cargando roles disponibles...'
                                  : selectedRoles.length === 0
                                    ? 'El usuario no tiene roles asignados.'
                                    : 'Agregue o quite roles; los demás se conservan.')
                            }
                            sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                          />
                        )}
                      />
                    )
                  }}
                />
                {rolesLoading && (
                  <span className='flex items-center gap-2 text-xs text-[#6B7280]'>
                    <CircularProgress size={12} /> Cargando roles...
                  </span>
                )}
              </>
            ) : (
              <Controller
                name='initialRoleId'
                control={control}
                render={({ field: { ref, ...field }, fieldState: { error } }) => (
                  <TextField
                    {...field}
                    value={field.value ?? ''}
                    inputRef={ref}
                    select
                    size='small'
                    label='Rol inicial en el ERP'
                    fullWidth
                    disabled={roleEditorDisabled}
                    error={Boolean(error || rolesError)}
                    helperText={
                      error?.message || rolesError ||
                      (rolesLoading ? 'Cargando roles disponibles...' : 'Seleccione el rol con el que se creará el usuario.')
                    }
                    sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                  >
                    {roleOptions.map(role => (
                      <MenuItem key={role.id} value={role.id} className='flex flex-col items-start py-2'>
                        <span className='font-bold text-sm text-[#1E1B2E]'>{role.name}</span>
                        <span className='text-xs text-[#6B7280]'>{role.description || 'Rol del sistema'}</span>
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            )}

            <Controller
              name='estado'
              control={control}
              render={({ field: { ref, ...field }, fieldState: { error } }) => (
                <TextField
                  {...field}
                  inputRef={ref}
                  select
                  size='small'
                  label='Estado de la Cuenta'
                  fullWidth
                  disabled={submitting}
                  error={Boolean(error)}
                  helperText={error?.message}
                  sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                >
                  <MenuItem value='ACTIVO'>
                    <span className='font-semibold text-success'>● Activo (Acceso habilitado)</span>
                  </MenuItem>
                  <MenuItem value='INACTIVO'>
                    <span className='font-semibold text-textSecondary'>○ Inactivo (Acceso suspendido)</span>
                  </MenuItem>
                  {userToEdit?.estado === 'INVITADO' && (
                    <MenuItem value='INVITADO'>
                      <span className='font-semibold text-textSecondary'>○ Invitado (Invitación pendiente)</span>
                    </MenuItem>
                  )}
                </TextField>
              )}
            />

            <div className='mt-auto pt-6 flex items-center justify-end gap-2.5'>
              <Button
                variant='outlined'
                onClick={onClose}
                disabled={submitting}
                sx={{
                  borderRadius: '9999px',
                  borderColor: '#E6E4F0',
                  color: '#6B7280',
                  textTransform: 'none',
                  fontWeight: 600,
                  px: 3
                }}
              >
                Cancelar
              </Button>
              <Button
                type='submit'
                variant='contained'
                disabled={submitting || roleEditorDisabled || requiresSelfConfirmation || overRoleLimit}
                startIcon={submitting ? <CircularProgress size={16} color='inherit' /> : <i className='tabler-check' />}
                sx={{
                  borderRadius: '9999px',
                  backgroundColor: '#6C5CE7',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  textTransform: 'none',
                  px: 3.5,
                  boxShadow: '0 4px 14px rgba(108, 92, 231, 0.35)',
                  '&:hover': { backgroundColor: '#5B4CDB' }
                }}
              >
                {submitting ? 'Guardando...' : 'Guardar'}
              </Button>
            </div>
          </form>
        </div>
      </Drawer>

      <Dialog open={pendingZeroRole !== null} onClose={() => setPendingZeroRole(null)}>
        <DialogTitle>Quitar todos los roles</DialogTitle>
        <DialogContent>
          <DialogContentText>
            El usuario quedará sin roles y perderá el acceso a las funciones protegidas. Roles que se
            quitarán:
          </DialogContentText>
          <ul className='mt-2 list-disc pl-5 text-sm text-[#1E1B2E]'>
            {removedRoles.map(role => (
              <li key={role.id}>{role.name}</li>
            ))}
          </ul>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPendingZeroRole(null)}>Cancelar</Button>
          <Button
            color='error'
            variant='contained'
            onClick={() => {
              const data = pendingZeroRole

              setPendingZeroRole(null)

              if (data) {
                void performSave(data)
              }
            }}
          >
            Quitar roles
          </Button>
        </DialogActions>
      </Dialog>
    </>
  )
}
