import { test, expect } from '@playwright/test'

import { loginAsAdmin } from './helpers/auth'

test.describe('Módulo de Inventario E2E', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsAdmin(page)
  })

  test('Carga el catálogo de productos y muestra artículos base', async ({ page }) => {
    await page.goto('/inventory/products')
    await page.waitForLoadState('domcontentloaded')

    // Verificar que la vista del catálogo esté montada
    await expect(page.getByText('Productos', { exact: true }).first()).toBeVisible({ timeout: 15000 })

    // Verificar que el producto semilla aparezca en la vista
    await expect(page.getByText('Café Molido Premium 500g').filter({ visible: true }).first()).toBeVisible({ timeout: 10000 })
  })

  test('Navega al formulario de creación de nuevo producto', async ({ page }) => {
    await page.goto('/inventory/products')
    await page.waitForLoadState('domcontentloaded')

    // Abrir el alta de producto (ruta dedicada o drawer según la vista)
    const nuevoBtn = page.getByText('Nuevo', { exact: true }).first()

    await expect(nuevoBtn).toBeVisible()
    await nuevoBtn.click()

    await expect(async () => {
      const openedRoute = /\/inventory\/products\/(create|new)/.test(page.url())
      const openedDialog = (await page.locator('[role="dialog"]').count()) > 0

      expect(openedRoute || openedDialog).toBeTruthy()
    }).toPass({ timeout: 15000 })
  })
})
