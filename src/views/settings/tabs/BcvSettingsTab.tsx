'use client'

import React, { useEffect, useState } from 'react'

import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'

import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Alert from '@mui/material/Alert'
import Typography from '@mui/material/Typography'
import TextField from '@mui/material/TextField'
import Button from '@mui/material/Button'
import Switch from '@mui/material/Switch'
import FormControlLabel from '@mui/material/FormControlLabel'

import InputAdornment from '@mui/material/InputAdornment'
import CircularProgress from '@mui/material/CircularProgress'

import CustomChip from '@core/components/mui/Chip'

import { BcvAuditHistoryTable } from '../components/BcvAuditHistoryTable'
import {
  bcvManualRateSchema,
  type BcvManualRateFormValues
} from '../schemas/bcvManualRateSchema'
import { formatDateTime } from '@/utils/dateFormatter'
import {
  getNumericInputProps,
  handleNumericKeyDown,
  sanitizeNumericValue
} from '@/utils/numericInput'
import type { BcvRateConfig } from '@/types/settingsTypes'

interface Props {
  bcvConfig: BcvRateConfig
  onUpdateRate: (tasa: number, modo: 'AUTOMATICO_7AM' | 'MANUAL', motivo: string) => Promise<void>
  onToggleAutoMode: (auto: boolean) => Promise<void>
  onRefresh: () => Promise<void>
}

export const BcvSettingsTab: React.FC<Props> = ({
  bcvConfig,
  onUpdateRate,
  onToggleAutoMode,
  onRefresh
}) => {
  const isAuto = bcvConfig.modoActualizacion === 'AUTOMATICO_7AM'
  const syncStatus = bcvConfig.syncStatus
  const jobDisabled = syncStatus !== undefined && syncStatus.enabled === false
  const isStale = Boolean(syncStatus?.stale)
  const isFallback = Boolean(bcvConfig.isFallback)
  const sourceLabel = bcvConfig.fuenteOficial || 'BCV'

  const [toggling, setToggling] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors, isSubmitting, dirtyFields }
  } = useForm<BcvManualRateFormValues>({
    resolver: zodResolver(bcvManualRateSchema),
    defaultValues: {
      manualRate: bcvConfig.tasaActiva > 0 ? bcvConfig.tasaActiva.toString() : '',
      motivo: ''
    }
  })

  useEffect(() => {
    if (!dirtyFields.manualRate && bcvConfig.tasaActiva > 0) {
      setValue('manualRate', bcvConfig.tasaActiva.toString(), { shouldDirty: false })
    }
  }, [bcvConfig.tasaActiva, dirtyFields.manualRate, setValue])

  const handleRefresh = async () => {
    setRefreshing(true)

    try {
      await onRefresh()
    } finally {
      setRefreshing(false)
    }
  }

  const handleToggle = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked

    setToggling(true)

    try {
      await onToggleAutoMode(checked)
    } finally {
      setToggling(false)
    }
  }

  const onSubmitManualRate = async (values: BcvManualRateFormValues) => {
    const parsedRate = Number(values.manualRate)

    await onUpdateRate(parsedRate, 'MANUAL', values.motivo.trim())
    reset({
      manualRate: parsedRate.toString(),
      motivo: ''
    })
  }

  return (
    <div className='flex flex-col gap-5'>
      {/* KPI Principal y Controles de Tasa */}
      <div className='grid grid-cols-1 md:grid-cols-12 gap-5'>
        {/* KPI de Tasa Activa (5 cols) */}
        <div className='md:col-span-5'>
          <Card
            sx={{
              backgroundColor: '#FFFFFF',
              borderRadius: '20px',
              border: '1px solid #E6E4F0',
              boxShadow: '0 4px 18px 0 rgba(108, 92, 231, 0.05)',
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center'
            }}
          >
            <CardContent className='p-6 flex flex-col gap-2'>
              <div className='flex items-center justify-between'>
                <span className='text-xs font-semibold text-[#6B7280] uppercase tracking-wider'>
                  Tasa BCV activa
                </span>
                <CustomChip
                  size='small'
                  variant='tonal'
                  color={!isAuto ? 'success' : jobDisabled ? 'secondary' : 'info'}
                  label={
                    !isAuto
                      ? 'Modo Manual Activo'
                      : jobDisabled
                        ? 'Sincronización deshabilitada'
                        : 'Programada'
                  }
                />
              </div>

              <div className='flex items-baseline gap-2 mt-1'>
                <Typography variant='h3' className='font-mono font-bold text-[#6C5CE7]'>
                  {Number(bcvConfig.tasaActiva).toFixed(2)}
                </Typography>
                <span className='text-sm font-bold text-[#1E1B2E]'>Bs. / USD</span>
              </div>

              <span className='text-xs text-[#6B7280] mt-1 flex items-center gap-1.5'>
                <i className='tabler-clock text-[#6C5CE7]' />
                {bcvConfig.ultimaSincronizacion
                  ? formatDateTime(bcvConfig.ultimaSincronizacion)
                  : 'Sin sincronización registrada'}
              </span>

              <span className='text-[11px] text-[#6B7280]'>
                Fuente: <strong>{sourceLabel}</strong>
                {isFallback ? ' · usando tasa configurada' : ''}
              </span>

              <div className='mt-1'>
                <Button
                  size='small'
                  variant='outlined'
                  onClick={handleRefresh}
                  disabled={refreshing}
                  startIcon={
                    refreshing ? (
                      <CircularProgress size={14} color='inherit' />
                    ) : (
                      <i className='tabler-refresh text-sm' />
                    )
                  }
                  sx={{
                    borderRadius: '9999px',
                    textTransform: 'none',
                    fontWeight: 600,
                    borderColor: '#DCD8EC',
                    color: '#6C5CE7'
                  }}
                >
                  {refreshing ? 'Actualizando...' : 'Actualizar con BCV'}
                </Button>
              </div>

              {(isStale || isFallback) && (
                <Alert severity='warning' variant='standard' sx={{ borderRadius: '12px', mt: 1 }}>
                  {isFallback
                    ? 'No hay tasa oficial sincronizada; se usa la tasa configurada manualmente.'
                    : 'La tasa oficial podría estar desactualizada. Verifique la sincronización.'}
                </Alert>
              )}

              <div className='mt-3 pt-3 border-t border-[#F4F3F8] text-[11px] text-[#6B7280] leading-relaxed'>
                Esta tasa gobierna la conversión dual en Compras, Presupuestos de Venta, Terminales POS y Valoración del Kárdex.
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Panel de Conmutación y Sobre-escritura (7 cols) */}
        <div className='md:col-span-7'>
          <Card
            sx={{
              backgroundColor: '#FFFFFF',
              borderRadius: '20px',
              border: '1px solid #E6E4F0',
              boxShadow: '0 4px 18px 0 rgba(108, 92, 231, 0.04)',
              height: '100%'
            }}
          >
            <CardContent className='p-6 flex flex-col gap-4'>
              <div className='flex items-center justify-between flex-wrap gap-2'>
                <div>
                  <Typography variant='subtitle1' className='font-bold text-[#1E1B2E]'>
                    Política de Actualización Cambiaria
                  </Typography>
                  <span className='text-xs text-[#6B7280]'>
                    Elija entre sincronización desatendida o control manual
                  </span>
                </div>

                <div className='flex items-center gap-2'>
                  {toggling && (
                    <CircularProgress
                      size={16}
                      color='primary'
                      aria-label='Cambiando modo de actualización cambiaria'
                    />
                  )}
                  <FormControlLabel
                    control={
                      <Switch
                        checked={isAuto}
                        onChange={handleToggle}
                        disabled={toggling}
                        color='primary'
                      />
                    }
                    label={
                      isAuto ? (
                        <span className='text-xs font-semibold text-[#1E1B2E]'>
                          Sincronización Automática (7:00 AM)
                        </span>
                      ) : (
                        <CustomChip
                          size='small'
                          color='success'
                          variant='tonal'
                          icon={<i className='tabler-circle-check text-sm' />}
                          label='Modo Manual Habilitado'
                        />
                      )
                    }
                  />
                </div>
              </div>

              {isAuto ? (
                <div className='bg-[#F8F7FC] p-4 rounded-2xl border border-[#E6E4F0] flex items-center gap-3 my-auto'>
                  <div className='w-10 h-10 rounded-full bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center shrink-0'>
                    <i className='tabler-refresh text-xl' />
                  </div>
                  <div>
                    <span className='font-bold text-xs text-[#1E1B2E] block'>
                      {jobDisabled
                        ? 'Sincronización automática deshabilitada en el servidor'
                        : 'Sincronización desatendida activa'}
                    </span>
                    <span className='text-xs text-[#6B7280] leading-relaxed'>
                      {jobDisabled
                        ? 'La ingesta automática está deshabilitada por configuración del servidor. La tasa se actualiza manualmente; habilite BCV_SYNC_ENABLED para activarla.'
                        : 'El sistema sincroniza la tasa oficial según la programación configurada en el servidor (por defecto 07:00 America/Caracas). Para sobreescribir la tasa, desactive el switch arriba.'}
                    </span>
                    {syncStatus?.lastResult && (
                      <span className='text-[11px] text-[#6B7280] block mt-1'>
                        Último resultado: {syncStatus.lastResult}
                        {syncStatus.nextRunAt
                          ? ` · Próxima ejecución: ${formatDateTime(syncStatus.nextRunAt)}`
                          : ''}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <form
                  noValidate
                  onSubmit={handleSubmit(onSubmitManualRate)}
                  className='flex flex-col gap-3 my-auto'
                >
                  <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                    <Controller
                      name='manualRate'
                      control={control}
                      render={({ field }) => (
                        <TextField
                          {...field}
                          size='small'
                          label='Nueva Tasa Manual (VES/USD)'
                          type='text'
                          onKeyDown={e => handleNumericKeyDown(e, { allowDecimal: true })}
                          onChange={e =>
                            field.onChange(
                              sanitizeNumericValue(e.target.value, {
                                allowDecimal: true,
                                maxDecimals: 4
                              })
                            )
                          }
                          error={Boolean(errors.manualRate)}
                          helperText={errors.manualRate?.message}
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                          slotProps={{
                            htmlInput: getNumericInputProps({ allowDecimal: true }),
                            input: {
                              endAdornment: <InputAdornment position='end'>Bs.</InputAdornment>
                            }
                          }}
                        />
                      )}
                    />

                    <Controller
                      name='motivo'
                      control={control}
                      render={({ field }) => (
                        <TextField
                          {...field}
                          size='small'
                          label='Motivo del Ajuste'
                          placeholder='Ej. Cierre de fin de semana / Caída BCV'
                          error={Boolean(errors.motivo)}
                          helperText={errors.motivo?.message}
                          sx={{ '& .MuiOutlinedInput-root': { borderRadius: '12px', backgroundColor: '#FAFAFC' } }}
                        />
                      )}
                    />
                  </div>

                  <div className='flex justify-end pt-1'>
                    <Button
                      type='submit'
                      variant='contained'
                      disabled={isSubmitting}
                      startIcon={
                        isSubmitting ? (
                          <CircularProgress size={16} color='inherit' />
                        ) : (
                          <i className='tabler-device-floppy' />
                        )
                      }
                      sx={{
                        borderRadius: '9999px',
                        backgroundColor: '#6C5CE7',
                        color: '#FFFFFF',
                        fontWeight: 600,
                        textTransform: 'none',
                        px: 3,
                        boxShadow: '0 4px 14px rgba(108, 92, 231, 0.3)',
                        '&:hover': { backgroundColor: '#5B4CDB' }
                      }}
                    >
                      {isSubmitting ? 'Aplicando...' : 'Aplicar'}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Historial de Auditoría Cambiaria */}
      <Card
        sx={{
          backgroundColor: '#FFFFFF',
          borderRadius: '20px',
          border: '1px solid #E6E4F0',
          boxShadow: '0 4px 18px 0 rgba(108, 92, 231, 0.04)'
        }}
      >
        <CardContent className='p-6 flex flex-col gap-4'>
          <div className='flex items-center justify-between'>
            <div>
              <Typography variant='h6' className='font-bold text-[#1E1B2E]'>
                Bitácora de Auditoría de Tasas Cambiarias
              </Typography>
            </div>
            <CustomChip
              size='small'
              label={`${bcvConfig.historial.length} registros`}
              color='primary'
              variant='tonal'
            />
          </div>

          <BcvAuditHistoryTable entries={bcvConfig.historial} />
        </CardContent>
      </Card>
    </div>
  )
}
