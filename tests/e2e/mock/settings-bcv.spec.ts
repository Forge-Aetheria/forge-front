import { expect, test, type Page } from '@playwright/test'

import { SETTINGS_BCV_MOCK_SCENARIO_KEY } from '../../../src/mocks/handlers/settingsHandlers'
import { loginAsAdmin } from './helpers/auth'

const manualReason = 'Ajuste de tasa manual'
const spanishError = 'No se pudo obtener la tasa oficial del BCV. Inténtalo de nuevo más tarde.'
const successMessage = 'Tasa oficial BCV actualizada.'

async function openBcvSettings(page: Page, providerUnavailable = false) {
  const timestamp = new Date(Date.now() - 60_000).toISOString()

  await page.addInitScript(({ key, value }) => sessionStorage.setItem(key, value), {
    key: SETTINGS_BCV_MOCK_SCENARIO_KEY,
    value: JSON.stringify({
      providerUnavailable,
      config: {
        modoActualizacion: 'MANUAL',
        tasaActiva: 50,
        ultimaSincronizacion: timestamp,
        historial: [
          {
            id: 'mock-manual-adjustment',
            fechaHora: timestamp,
            tasaVes: 50,
            origen: 'MANUAL',
            responsableNombre: 'Admin Tester',
            motivo: manualReason
          }
        ]
      }
    })
  })
  await loginAsAdmin(page)
  await page.goto('/settings')
  await page.getByRole('tab', { name: 'Monedas & Tasa BCV' }).click()

  await expect(page.getByRole('heading', { name: '50.00', exact: true })).toBeVisible()
  await expect(page.getByText('Modo Manual Activo', { exact: true })).toBeVisible()
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1)
  await expect(page.getByRole('table').getByText(manualReason)).toBeVisible()
}

function watchBcvOperations(page: Page) {
  const operations: string[] = []

  page.on('request', request => {
    if (request.method() !== 'POST' || !new URL(request.url()).pathname.endsWith('/graphql')) return

    const payload = request.postDataJSON() as { query?: string; variables?: { key?: string } } | null
    const operation = payload?.query?.match(/\b(?:query|mutation)\s+(\w+)/)?.[1]

    if (operation === 'GetTenantSetting' && payload?.variables?.key !== 'company.bcvConfig') return
    if (operation) operations.push(operation)
  })

  return operations
}

test.describe('Configuración de la tasa BCV', () => {
  test('adopta la tasa oficial y recarga el modo y la bitácora', async ({ page }) => {
    await openBcvSettings(page)
    const operations = watchBcvOperations(page)

    await page.getByRole('button', { name: 'Actualizar con BCV' }).click()

    await expect(page.getByText(successMessage, { exact: true })).toBeVisible()
    const refreshIndex = operations.indexOf('RefreshBcvRate')

    expect(refreshIndex).toBeGreaterThanOrEqual(0)
    expect(operations.slice(refreshIndex + 1)).toEqual(
      expect.arrayContaining(['GetActiveBcvRate', 'GetTenantSetting', 'GetBcvSyncStatus'])
    )
    await expect(page.getByRole('heading', { name: '46.25', exact: true })).toBeVisible()
    await expect(page.getByText('Modo Manual Activo', { exact: true })).toHaveCount(0)
    await expect(page.getByText('Programada', { exact: true })).toBeVisible()
    await expect(page.getByText('Sincronización Automática (7:00 AM)', { exact: true })).toBeVisible()

    const history = page.getByRole('table').locator('tbody tr')

    await expect(history).toHaveCount(2)
    await expect(history.nth(0)).toContainText('Automático BCV')
    await expect(history.nth(0)).toContainText('46.25 Bs.')
    await expect(history.nth(1)).toContainText(manualReason)
  })

  test('mantiene el estado manual cuando falla el proveedor', async ({ page }) => {
    await openBcvSettings(page, true)
    const operations = watchBcvOperations(page)
    const history = page.getByRole('table').locator('tbody tr')
    const originalHistory = await history.allTextContents()

    await page.getByRole('button', { name: 'Actualizar con BCV' }).click()

    await expect(page.getByText(spanishError, { exact: true })).toBeVisible()
    expect(operations).toContain('RefreshBcvRate')
    await expect(page.getByText(successMessage, { exact: true })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: '50.00', exact: true })).toBeVisible()
    await expect(page.getByText('Modo Manual Activo', { exact: true })).toBeVisible()
    await expect(history).toHaveText(originalHistory)
  })
})
