import { test, expect } from '@playwright/test'

test.describe('Autenticación y Sesión E2E', () => {
  test('Flujo de Login con credenciales válidas redirige a dashboard', async ({ page }) => {
    await page.goto('/login')
    await page.waitForLoadState('domcontentloaded')

    // Llenar formulario
    await page.getByPlaceholder('tu-email@empresa.com').fill('admin@forge.test')
    await page.getByPlaceholder('············').fill('password123')

    // Submit
    await page.locator('button[type="submit"]').click()

    // Debe navegar fuera de login (hacia /home o /dashboard)
    await expect(page).not.toHaveURL(/\/login/, { timeout: 15000 })
  })

  test('Login con credenciales incorrectas muestra alerta de error', async ({ page }) => {
    await page.goto('/login')
    await page.waitForLoadState('domcontentloaded')

    await page.getByPlaceholder('tu-email@empresa.com').fill('invalid@forge.test')
    await page.getByPlaceholder('············').fill('wrong-password')

    await page.locator('button[type="submit"]').click()

    // Debe mostrar la alerta de error
    const alert = page.locator('.MuiAlert-message')

    await expect(alert).toBeVisible({ timeout: 10000 })
    await expect(alert).toContainText('Credenciales inválidas')
  })

  test('Middleware bloquea rutas protegidas con punto sin bypass (TICK-097)', async ({ page }) => {
    await page.goto('/contacts/acme.corp')
    await expect(page).toHaveURL(/\/login\?redirectTo=%2Fcontacts%2Facme\.corp/, { timeout: 10000 })
  })

  test('Login neutraliza redirectTo malicioso (open-redirect) hacia /home (TICK-097)', async ({ page }) => {
    await page.goto('/login?redirectTo=//evil.example.com/phish')
    await page.waitForLoadState('domcontentloaded')

    await page.getByPlaceholder('tu-email@empresa.com').fill('admin@forge.test')
    await page.getByPlaceholder('············').fill('password123')
    await page.locator('button[type="submit"]').click()

    await expect(page).toHaveURL(/\/home$/, { timeout: 15000 })
  })

  test('Respuestas incluyen headers de seguridad HTTP (TICK-097)', async ({ request }) => {
    const res = await request.get('/login')

    expect(res.headers()['x-frame-options']).toBe('DENY')
    expect(res.headers()['x-content-type-options']).toBe('nosniff')
    expect(res.headers()['referrer-policy']).toBe('strict-origin-when-cross-origin')
    expect(res.headers()['content-security-policy']).toContain("frame-ancestors 'none'")
  })
})
