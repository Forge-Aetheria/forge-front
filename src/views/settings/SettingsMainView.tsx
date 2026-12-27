'use client'

import React, { useState, useEffect, useCallback } from 'react'

import { useRouter } from 'next/navigation'

import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Typography from '@mui/material/Typography'
import Tabs from '@mui/material/Tabs'
import Tab from '@mui/material/Tab'

import Button from '@mui/material/Button'
import Skeleton from '@mui/material/Skeleton'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'

import CustomChip from '@core/components/mui/Chip'

import { useAuth } from '@/contexts/AuthContext'
import {
  ErpUserPartialUpdateError,
  ErpUserRefreshError,
  settingsService
} from '@/services/settingsService'
import { translateApiError } from '@/utils/apiErrorTranslator'

import { CompanySettingsTab } from './tabs/CompanySettingsTab'
import { BcvSettingsTab } from './tabs/BcvSettingsTab'
import { UsersManagementTab } from './tabs/UsersManagementTab'
import { FiscalRulesTab } from './tabs/FiscalRulesTab'
import { RolesManagementTab } from './tabs/RolesManagementTab'
import type { RoleSaveData } from './components/RoleEditorView'

import type {
  UserProfile,
  CompanySettings,
  BcvRateConfig,
  ErpPermission,
  ErpRole,
  ErpUser,
  FiscalRulesConfig,
  UserAccountStatus
} from '@/types/settingsTypes'

const SettingsMainView: React.FC = () => {
  const router = useRouter()
  const { user, hasPermission, hasModule, refreshUser } = useAuth()

  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState(0)

  // Data States
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [company, setCompany] = useState<CompanySettings | null>(null)
  const [bcvConfig, setBcvConfig] = useState<BcvRateConfig | null>(null)
  const [erpUsers, setErpUsers] = useState<ErpUser[]>([])
  const [fiscalRules, setFiscalRules] = useState<FiscalRulesConfig | null>(null)
  const [roles, setRoles] = useState<ErpRole[]>([])
  const [permissions, setPermissions] = useState<ErpPermission[]>([])
  const [rolesLoading, setRolesLoading] = useState(false)
  const [catalogError, setCatalogError] = useState('')

  const canReadRoles = hasPermission('iam:role:read')
  const canCreateRole = hasPermission('iam:role:create')
  const canUpdateRole = hasPermission('iam:role:update')
  const canDeleteRole = hasPermission('iam:role:delete')
  const canSetRolePermissions = hasPermission('iam:role:set-permissions')

  // `iam:role:*` is part of the tenant permission catalog, so the owner/admin can
  // grant any of these actions to any custom role via the matrix. Whoever holds
  // any role-management permission sees the surface; owner/admin always does.
  const canManageRoles =
    canReadRoles ||
    canCreateRole ||
    canUpdateRole ||
    canDeleteRole ||
    canSetRolePermissions

  const effectiveRole = profile?.rol
    ? String(profile.rol).toUpperCase()
    : String(user?.role || (user?.roles && user?.roles[0]) || 'UNASSIGNED').toUpperCase()

  const isAdmin = effectiveRole === 'ADMIN' || effectiveRole === 'OWNER'
  const showRolesTab = canManageRoles || isAdmin

  // Toast
  const [toast, setToast] = useState<{
    open: boolean
    message: string
    severity: 'success' | 'error' | 'info' | 'warning'
  }>({ open: false, message: '', severity: 'success' })

  const loadData = useCallback(async () => {
    setLoading(true)

    const [prof, comp, bcv, usrs, rules, rolesResult, permissionsResult] =
      await Promise.allSettled([
        settingsService.getUserProfile(),
        settingsService.getCompanySettings(),
        settingsService.getBcvSettings(),
        settingsService.getErpUsers(),
        settingsService.getFiscalRules(),
        showRolesTab ? settingsService.getRoles() : Promise.resolve<ErpRole[]>([]),
        showRolesTab ? settingsService.getPermissions() : Promise.resolve<ErpPermission[]>([])
      ])

    if (prof.status === 'fulfilled') setProfile(prof.value)
    if (comp.status === 'fulfilled') setCompany(comp.value)
    if (bcv.status === 'fulfilled') setBcvConfig(bcv.value)
    if (usrs.status === 'fulfilled') setErpUsers(usrs.value)
    if (rules.status === 'fulfilled') setFiscalRules(rules.value)
    if (rolesResult.status === 'fulfilled') setRoles(rolesResult.value)

    if (permissionsResult.status === 'fulfilled') {
      setPermissions(permissionsResult.value)
      setCatalogError('')
    } else if (showRolesTab) {
      setCatalogError('No se pudo cargar el catálogo de permisos; no es posible editar roles.')
    }

    const results = [prof, comp, bcv, usrs, rules]

    const failed = results.find(
      result => result.status === 'rejected'
    ) as PromiseRejectedResult | undefined

    if (failed) {
      const reason = failed.reason instanceof Error ? failed.reason.message : 'Error desconocido'

      setToast({
        open: true,
        message: `No se pudo cargar toda la configuración: ${reason}`,
        severity: 'error'
      })
    }

    setLoading(false)
  }, [showRolesTab])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Handlers for Company
  const handleSaveCompany = async (data: Partial<CompanySettings>) => {
    try {
      const updated = await settingsService.updateCompanySettings(data)

      setCompany(updated)
      setToast({ open: true, message: 'Datos de la empresa actualizados exitosamente.', severity: 'success' })
    } catch (err: unknown) {
      setToast({
        open: true,
        message: translateApiError(err, 'Error al guardar datos de empresa.'),
        severity: 'error'
      })
    }
  }

  // Handlers for BCV
  const handleUpdateBcvRate = async (
    tasa: number,
    modo: 'AUTOMATICO_7AM' | 'MANUAL',
    motivo: string
  ) => {
    try {
      const responsable = profile?.nombre ? `${profile.nombre} (${profile.rol})` : 'Administrador'
      const updated = await settingsService.updateBcvRate(tasa, modo, motivo, responsable)

      setBcvConfig(updated)
      setToast({ open: true, message: `Tasa BCV fijada en ${tasa.toFixed(2)} Bs/USD.`, severity: 'success' })
    } catch (err: unknown) {
      setToast({
        open: true,
        message: translateApiError(err, 'Error al actualizar tasa BCV.'),
        severity: 'error'
      })
    }
  }

  const handleRefreshBcv = async () => {
    try {
      const updated = await settingsService.refreshBcvRate()

      setBcvConfig(updated)
      setToast({ open: true, message: 'Tasa oficial BCV actualizada.', severity: 'success' })
    } catch (err: unknown) {
      setToast({
        open: true,
        message: translateApiError(err, 'No se pudo actualizar la tasa BCV.'),
        severity: 'error'
      })
    }
  }

  const handleToggleBcvAutoMode = async (auto: boolean) => {
    try {
      const responsable = profile?.nombre ? `${profile.nombre} (${profile.rol})` : 'Administrador'
      const updated = await settingsService.toggleBcvAutoMode(auto, responsable)

      setBcvConfig(updated)
      setToast({
        open: true,
        message: auto
          ? 'Sincronización desatendida BCV activada.'
          : 'Modo manual activado para sobreescritura.',
        severity: 'info'
      })
    } catch (err: unknown) {
      setToast({
        open: true,
        message: translateApiError(err, 'Error al cambiar modo BCV.'),
        severity: 'error'
      })
    }
  }

  // Handlers for ERP Users
  const handleCreateErpUser = async (data: {
    nombre: string
    email: string
    telefono?: string
    initialRoleId: string
    passwordInicial?: string
    estado?: UserAccountStatus
  }) => {
    try {
      await settingsService.createErpUser({
        nombre: data.nombre,
        email: data.email,
        telefono: data.telefono,
        initialRoleId: data.initialRoleId,
        passwordInicial: data.passwordInicial || '123456',
        estado: data.estado
      })
      const freshUsers = await settingsService.getErpUsers()

      setErpUsers(freshUsers)
      setToast({ open: true, message: `Usuario ${data.nombre} creado exitosamente.`, severity: 'success' })
    } catch (err: unknown) {
      setToast({
        open: true,
        message: translateApiError(err, 'Error al crear usuario.'),
        severity: 'error'
      })
      throw err
    }
  }

  const handleUpdateErpUser = async (
    id: string,
    data: {
      nombre: string
      email?: string
      telefono?: string
      roleIds: string[]
      estado: UserAccountStatus
      password?: string
    }
  ) => {
    try {
      await settingsService.updateErpUser(id, {
        nombre: data.nombre,
        telefono: data.telefono,
        roleIds: data.roleIds,
        estado: data.estado,
        password: data.password
      })
      const freshUsers = await settingsService.getErpUsers()

      setErpUsers(freshUsers)

      const successMsg = data.password
        ? 'Usuario y contraseña actualizados exitosamente.'
        : 'Usuario actualizado exitosamente.'

      setToast({ open: true, message: successMsg, severity: 'success' })
    } catch (err: unknown) {
      if (err instanceof ErpUserRefreshError) {
        setToast({
          open: true,
          message: translateApiError(err, 'El usuario se actualizó, pero no se pudo recargar la lista.'),
          severity: 'warning'
        })

        try {
          const freshUsers = await settingsService.getErpUsers()

          setErpUsers(freshUsers)
        } catch {
          // The refresh warning already explains the stale view.
        }
      } else if (err instanceof ErpUserPartialUpdateError) {
        setToast({
          open: true,
          message: translateApiError(err, 'Error parcial al actualizar usuario.'),
          severity: 'error'
        })
      } else {
        setToast({
          open: true,
          message: translateApiError(err, 'Error al actualizar usuario.'),
          severity: 'error'
        })
      }

      throw err
    }
  }

  const handleToggleUserStatus = async (id: string) => {
    try {
      const updated = await settingsService.toggleErpUserStatus(id)
      const freshUsers = await settingsService.getErpUsers()

      setErpUsers(freshUsers)
      setToast({
        open: true,
        message: `Estado de ${updated.nombre} cambiado a ${updated.estado}.`,
        severity: updated.estado === 'ACTIVO' ? 'success' : 'warning'
      })
    } catch (err: unknown) {
      setToast({
        open: true,
        message: translateApiError(err, 'Error al cambiar estado.'),
        severity: 'error'
      })
    }
  }

  // Handlers for Fiscal Rules
  const handleSaveFiscalRules = async (data: Partial<FiscalRulesConfig>) => {
    try {
      const updated = await settingsService.updateFiscalRules(data)

      setFiscalRules(updated)
      setToast({ open: true, message: 'Reglas fiscales guardadas correctamente.', severity: 'success' })
    } catch (err: unknown) {
      setToast({
        open: true,
        message: translateApiError(err, 'Error al guardar reglas fiscales.'),
        severity: 'error'
      })
    }
  }

  // Handlers for Roles
  const refreshRoles = async () => {
    const fresh = await settingsService.getRoles()

    setRoles(fresh)
  }

  const handleCreateRole = async (data: RoleSaveData) => {
    setRolesLoading(true)

    try {
      const created = await settingsService.createRole({
        name: data.name,
        description: data.description
      })

      if (data.permissionIds.length > 0) {
        await settingsService.setRolePermissions({
          id: created.id,
          permissionIds: data.permissionIds,
          previousPermissionIds: []
        })
      }

      await refreshRoles()
      await refreshUser().catch(() => undefined)
      setToast({ open: true, message: 'Rol creado correctamente.', severity: 'success' })
    } finally {
      setRolesLoading(false)
    }
  }

  const handleUpdateRole = async (data: RoleSaveData) => {
    if (!data.id) return

    setRolesLoading(true)

    try {
      // Permissions first: `expectedUpdatedAt` must match the version the editor
      // loaded. Calling updateRole first would bump Role.updatedAt and make the
      // permission write fail with a false "data changed" conflict.
      await settingsService.setRolePermissions({
        id: data.id,
        permissionIds: data.permissionIds,
        previousPermissionIds: data.previousPermissionIds,
        confirmReplace: data.confirmReplace,
        expectedUpdatedAt: data.expectedUpdatedAt
      })

      await settingsService.updateRole({
        id: data.id,
        name: data.name,
        description: data.description
      })

      await refreshRoles()
      await refreshUser().catch(() => undefined)
      setToast({ open: true, message: 'Rol actualizado correctamente.', severity: 'success' })
    } finally {
      setRolesLoading(false)
    }
  }

  const handleDeleteRole = async (role: ErpRole) => {
    await settingsService.deleteRole(role.id)
    await refreshRoles()
    await refreshUser().catch(() => undefined)
    setToast({ open: true, message: 'Rol eliminado correctamente.', severity: 'success' })
  }

  if (loading) {
    return (
      <div className='flex flex-col gap-6 p-1'>
        <div className='flex items-center justify-between'>
          <Skeleton variant='text' width={260} height={40} />
          <Skeleton variant='rounded' width={160} height={36} sx={{ borderRadius: '9999px' }} />
        </div>
        <Skeleton variant='rounded' height={60} sx={{ borderRadius: '20px' }} />
        <Skeleton variant='rounded' height={400} sx={{ borderRadius: '20px' }} />
      </div>
    )
  }

  if (!isAdmin) {
    return (
      <div className='flex flex-col items-center justify-center min-h-[60vh] p-6 text-center'>
        <Card
          sx={{
            maxWidth: 500,
            borderRadius: '24px',
            border: '1px solid #E6E4F0',
            boxShadow: '0 8px 30px rgba(108, 92, 231, 0.08)'
          }}
        >
          <CardContent className='p-8 flex flex-col items-center gap-4'>
            <div className='w-16 h-16 rounded-full bg-[#FEF2F2] flex items-center justify-center text-[#EF4444] text-3xl'>
              <i className='tabler-lock-access' />
            </div>
            <Typography variant='h5' className='font-bold text-[#1E1B2E]'>
              Acceso Restringido
            </Typography>
            <Typography variant='body2' className='text-[#6B7280] leading-relaxed'>
              El módulo de <strong>Ajustes Generales del Sistema</strong> está reservado exclusivamente para usuarios con el rol de <strong>Administrador</strong>.
            </Typography>
            <Button
              variant='contained'
              onClick={() => router.push('/home')}
              sx={{
                borderRadius: '9999px',
                backgroundColor: '#6C5CE7',
                textTransform: 'none',
                fontWeight: 600,
                mt: 2,
                px: 4
              }}
            >
              Volver al Inicio
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className='flex flex-col gap-6 p-1'>
      {/* Header Principal */}
      <div className='flex flex-col md:flex-row md:items-center justify-between gap-4'>
        <div>
          <Typography variant='h4' className='font-bold text-[#1E1B2E]'>
            Ajustes del Sistema
          </Typography>
        </div>

        {company && (
          <div className='flex items-center gap-2.5 bg-[#FFFFFF] border border-[#E6E4F0] px-4 py-2 rounded-full shadow-xs'>
            {company.logoUrl ? (
              <img
                src={company.logoUrl}
                alt={company.nombreComercial}
                className='w-5 h-5 object-contain rounded'
              />
            ) : (
              <i className='tabler-building text-[#6C5CE7] text-base' />
            )}
            <span className='text-xs font-bold text-[#1E1B2E]'>{company.nombreComercial}</span>
            <CustomChip
              size='small'
              variant='tonal'
              color='secondary'
              label={company.rif}
            />
          </div>
        )}
      </div>

      {/* Tabs de Navegación de Ajustes */}
      <Card
        sx={{
          backgroundColor: '#FFFFFF',
          borderRadius: '20px',
          border: '1px solid #E6E4F0',
          boxShadow: '0 4px 18px 0 rgba(108, 92, 231, 0.04)',
          overflow: 'hidden'
        }}
      >
        <CardContent className='p-2 sm:p-3 border-b border-[#E6E4F0] bg-[#FAFAFC]'>
          <Tabs
            value={activeTab}
            onChange={(_, val) => setActiveTab(val)}
            variant='scrollable'
            scrollButtons='auto'
            sx={{
              minHeight: 46,
              '& .MuiTabs-indicator': {
                backgroundColor: '#6C5CE7',
                height: 3,
                borderRadius: '3px'
              },
              '& .MuiTab-root': {
                textTransform: 'none',
                fontWeight: 600,
                fontSize: '0.85rem',
                color: '#6B7280',
                minHeight: 44,
                px: 2.5,
                borderRadius: '12px',
                '&.Mui-selected': {
                  color: '#6C5CE7'
                }
              }
            }}
          >
            <Tab
              icon={<i className='tabler-building text-base' />}
              iconPosition='start'
              label='Empresa & Facturación'
            />
            <Tab
              icon={<i className='tabler-currency-dollar text-base' />}
              iconPosition='start'
              label='Monedas & Tasa BCV'
            />
            <Tab
              icon={<i className='tabler-users text-base' />}
              iconPosition='start'
              label='Usuarios'
            />
            <Tab
              icon={<i className='tabler-scale text-base' />}
              iconPosition='start'
              label='Fiscalidad & Reglas'
            />
            {showRolesTab && (
              <Tab
                icon={<i className='tabler-shield-lock text-base' />}
                iconPosition='start'
                label='Roles & Permisos'
              />
            )}
          </Tabs>
        </CardContent>

        <div className='p-4 sm:p-6'>
          {activeTab === 0 && company && (
            <CompanySettingsTab company={company} onSave={handleSaveCompany} />
          )}

          {activeTab === 1 && bcvConfig && (
            <BcvSettingsTab
              bcvConfig={bcvConfig}
              onUpdateRate={handleUpdateBcvRate}
              onToggleAutoMode={handleToggleBcvAutoMode}
              onRefresh={handleRefreshBcv}
            />
          )}

          {activeTab === 2 && (
            <UsersManagementTab
              users={erpUsers}
              isAdmin={isAdmin}
              currentUserId={user?.id}
              canAssignRoles={hasPermission('iam:user:assign-roles')}
              onCreateUser={handleCreateErpUser}
              onUpdateUser={handleUpdateErpUser}
              onToggleStatus={handleToggleUserStatus}
            />
          )}

          {activeTab === 3 && fiscalRules && (
            <FiscalRulesTab fiscalRules={fiscalRules} onSave={handleSaveFiscalRules} />
          )}

          {activeTab === 4 && showRolesTab && (
            <RolesManagementTab
              roles={roles}
              permissions={permissions}
              loading={rolesLoading}
              catalogError={catalogError}
              canCreate={canCreateRole}
              canUpdate={canUpdateRole}
              canDelete={canDeleteRole}
              canSetPermissions={canSetRolePermissions}
              hasModule={hasModule}
              onCreate={handleCreateRole}
              onUpdate={handleUpdateRole}
              onDelete={handleDeleteRole}
              onError={message => setToast({ open: true, message, severity: 'error' })}
            />
          )}
        </div>
      </Card>

      {/* Snackbar Notificaciones */}
      <Snackbar
        open={toast.open}
        autoHideDuration={4000}
        onClose={() => setToast(prev => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          severity={toast.severity}
          variant='filled'
          sx={{ borderRadius: '14px', fontWeight: 600 }}
        >
          {toast.message}
        </Alert>
      </Snackbar>
    </div>
  )
}

export default SettingsMainView
