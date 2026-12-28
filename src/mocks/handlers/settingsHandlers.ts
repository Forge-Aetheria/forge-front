import { HttpResponse } from 'msw'

import type { BcvRateConfig, BcvSyncStatus } from '../../types/settingsTypes'
import { gql } from '../graphql'
import { testStore } from '../store/testStore'

const BCV_CONFIG_KEY = 'company.bcvConfig'

export const SETTINGS_BCV_MOCK_SCENARIO_KEY = 'forge.mock.settingsBcv'

interface SettingsBcvScenario {
  config: Partial<BcvRateConfig>
  providerUnavailable?: boolean
}

function getScenario(): SettingsBcvScenario | null {
  if (typeof window === 'undefined') return null

  const scenario = window.sessionStorage.getItem(SETTINGS_BCV_MOCK_SCENARIO_KEY)

  return scenario ? JSON.parse(scenario) : null
}

function getConfigValue(): string {
  const stored = testStore.tenantSettings[BCV_CONFIG_KEY]
  const scenario = getScenario()

  return stored ?? (scenario ? JSON.stringify(scenario.config) : '')
}

function getBcvConfig(): Partial<BcvRateConfig> {
  try {
    return JSON.parse(getConfigValue()) ?? {}
  } catch {
    return {}
  }
}

function getActiveRate() {
  const config = getBcvConfig()
  const capturedAt = config.ultimaSincronizacion || new Date().toISOString()

  return {
    rate: String(config.tasaActiva ?? testStore.tenantSettings.bcv_rate ?? '54.50'),
    rateId: 'mock-active-bcv-rate',
    source: 'BCV',
    valueDate: new Date(capturedAt).toISOString().slice(0, 10) + 'T00:00:00.000Z',
    capturedAt
  }
}

export const settingsHandlers = [
  gql.query('GetActiveBcvRate', () => HttpResponse.json({ data: { activeBcvRate: getActiveRate() } })),

  gql.query('GetBcvSyncStatus', () => {
    const config = getBcvConfig()
    const activeRate = getActiveRate()

    const bcvSyncStatus: BcvSyncStatus = {
      enabled: true,
      lastRunAt: config.ultimaSincronizacion || null,
      lastResult: config.modoActualizacion === 'AUTOMATICO_7AM' ? 'updated' : null,
      nextRunAt: null,
      source: activeRate.source,
      rate: Number(activeRate.rate),
      stale: false
    }

    return HttpResponse.json({ data: { bcvSyncStatus } })
  }),

  gql.query('GetTenantSetting', ({ variables }) => {
    const { key } = variables as { key: string }

    return HttpResponse.json({
      data: { tenantSetting: key === BCV_CONFIG_KEY ? getConfigValue() : (testStore.tenantSettings[key] ?? '') }
    })
  }),

  gql.mutation('SetTenantSetting', ({ variables }) => {
    const { key, value } = (variables as { input: { key: string; value: string } }).input

    testStore.tenantSettings[key] = value

    return HttpResponse.json({ data: { setTenantSetting: { key, value } } })
  }),

  gql.mutation('RefreshBcvRate', () => {
    if (getScenario()?.providerUnavailable) {
      return HttpResponse.json({
        errors: [
          {
            message: 'No se pudo obtener la tasa oficial del BCV. Inténtalo de nuevo más tarde.',
            extensions: { code: 'BCV_PROVIDER_UNAVAILABLE' }
          }
        ]
      })
    }

    const config = getBcvConfig()
    const rate = 46.25
    const capturedAt = new Date().toISOString()
    const effectiveDate = capturedAt.slice(0, 10) + 'T00:00:00.000Z'
    const history = Array.isArray(config.historial) ? config.historial : []

    testStore.tenantSettings.bcv_rate = rate.toFixed(2)
    testStore.tenantSettings[BCV_CONFIG_KEY] = JSON.stringify({
      ...config,
      modoActualizacion: 'AUTOMATICO_7AM',
      tasaActiva: rate,
      ultimaSincronizacion: capturedAt,
      historial: [
        {
          id: crypto.randomUUID(),
          fechaHora: capturedAt,
          tasaVes: rate,
          origen: 'AUTOMATICO_7AM',
          responsableNombre: testStore.currentUser.nombre || 'Administrador',
          motivo:
            config.modoActualizacion === 'MANUAL'
              ? 'Actualización oficial BCV: cambio de modo manual a automático'
              : 'Actualización oficial BCV (refresco manual)'
        },
        ...history
      ].slice(0, 50)
    })

    return HttpResponse.json({ data: { refreshBcvRate: { rate, source: 'BCV', capturedAt, effectiveDate } } })
  })
]
