import { test, expect } from '@playwright/test'

import { loginAsAdmin } from './helpers/auth'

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

test.describe('Renovación reactiva de sesión (TICK-099)', () => {
  test.use({ serviceWorkers: 'block' })

  test('Token expirado en sesión activa rota transparentemente sin perder pantalla (TICK-099)', async ({ page }) => {
    await loginAsAdmin(page)

    let refreshCount = 0
    let replayedWithRotatedToken = false

    await page.route('**/graphql', async route => {
      const req = route.request()
      const postData = req.postData() || ''
      const authHeader = req.headers()['authorization'] || ''

      if (postData.includes('RefreshSession')) {
        refreshCount += 1
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              refreshSession: {
                accessToken: 'mock-refreshed-access-token-jwt',
                refreshToken: 'mock-refreshed-refresh-token-jwt',
                expiresIn: 3600,
                expiresAt: Math.floor(Date.now() / 1000) + 3600,
                tokenType: 'Bearer'
              }
            }
          })
        })

        return
      }

      if (authHeader === 'Bearer mock-access-token-jwt-test') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            errors: [{ message: 'Token expirado', extensions: { code: 'UNAUTHENTICATED' } }]
          })
        })

        return
      }

      if (authHeader === 'Bearer mock-refreshed-access-token-jwt') {
        replayedWithRotatedToken = true

        if (postData.includes('myPermissions')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ data: { myPermissions: [] } })
          })

          return
        }

        if (postData.includes('tenantLicense')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ data: { tenantLicense: { activeModules: [] } } })
          })

          return
        }

        if (postData.includes('myTenantOnboardingStatus')) {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              data: {
                myTenantOnboardingStatus: {
                  isCompleted: true,
                  completedAt: '2026-01-01T00:00:00.000Z',
                  onboardingCompleted: true,
                  onboardingCompletedAt: '2026-01-01T00:00:00.000Z'
                }
              }
            })
          })

          return
        }

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              me: {
                id: 'usr-admin-001',
                email: 'admin@forge.test',
                name: 'Admin Forge',
                role: 'ADMIN',
                roles: ['ADMIN'],
                tenantId: 'ten-001',
                tenantName: 'Forge Demo',
                tenantSlug: 'forge-demo'
              }
            }
          })
        })

        return
      }

      await route.continue()
    })

    await page.goto('/home')
    await page.waitForLoadState('networkidle')

    await expect(page).toHaveURL(/\/home/)
    expect(refreshCount).toBe(1)
    expect(replayedWithRotatedToken).toBe(true)

    const storedAccessToken = await page.evaluate(() => {
      const raw = localStorage.getItem('foundly_auth_session')

      return raw ? JSON.parse(raw).accessToken : null
    })

    expect(storedAccessToken).toBe('mock-refreshed-access-token-jwt')
  })

  test('Refresh token revocado limpia sesión y redirige a /login?redirectTo (TICK-099)', async ({ page }) => {
    await loginAsAdmin(page)

    await page.evaluate(() => {
      const raw = localStorage.getItem('foundly_auth_session')

      if (raw) {
        const parsed = JSON.parse(raw)

        parsed.refreshToken = 'revoked-refresh-token'
        localStorage.setItem('foundly_auth_session', JSON.stringify(parsed))
      }
    })

    await page.route('**/graphql', async route => {
      const req = route.request()
      const postData = req.postData() || ''
      const authHeader = req.headers()['authorization'] || ''

      if (postData.includes('RefreshSession')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            errors: [{ message: 'Sesión revocada', extensions: { code: 'UNAUTHENTICATED' } }]
          })
        })

        return
      }

      if (authHeader.startsWith('Bearer ')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            errors: [{ message: 'Token expirado', extensions: { code: 'UNAUTHENTICATED' } }]
          })
        })

        return
      }

      await route.continue()
    })

    await page.goto('/contacts', { waitUntil: 'domcontentloaded' }).catch(() => {})

    await expect(page).toHaveURL(/\/login\?redirectTo=%2Fcontacts/, { timeout: 15000 })

    const storedSession = await page.evaluate(() => localStorage.getItem('foundly_auth_session'))

    expect(storedSession).toBeNull()
  })
})

test.describe('Sincronización cross-tab de sesión (TICK-100)', () => {
  test.use({ serviceWorkers: 'block' })

  test('AUTH-16: Logout en Tab 1 transiciona limpiamente Tab 2 a /login sin llamadas a refresh (TICK-100)', async ({
    page,
    context
  }) => {
    let refreshCalls = 0

    await context.route('**/api/auth/refresh', async route => {
      refreshCalls += 1
      await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Unauthorized' }) })
    })

    await context.route('**/graphql', async route => {
      const postData = route.request().postData() || ''

      if (postData.includes('RefreshSession')) {
        refreshCalls += 1
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ errors: [{ message: 'No refresh expected', extensions: { code: 'UNAUTHENTICATED' } }] })
        })

        return
      }

      if (postData.includes('SignOut') || postData.includes('signOut')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { signOut: true } })
        })

        return
      }

      if (postData.includes('myPermissions')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { myPermissions: [] } })
        })

        return
      }

      if (postData.includes('tenantLicense')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { tenantLicense: { activeModules: [] } } })
        })

        return
      }

      if (postData.includes('myTenantOnboardingStatus')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            data: {
              myTenantOnboardingStatus: {
                isCompleted: true,
                completedAt: '2026-01-01T00:00:00.000Z',
                onboardingCompleted: true,
                onboardingCompletedAt: '2026-01-01T00:00:00.000Z'
              }
            }
          })
        })

        return
      }

      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            me: {
              id: 'usr-admin-test',
              email: 'admin@forge.test',
              name: 'Admin Tester',
              role: 'ADMIN',
              roles: ['ADMIN'],
              tenantId: 'ten-e2e-test',
              tenantName: 'Empresa Test E2E C.A.',
              tenantSlug: 'forge-demo'
            }
          }
        })
      })
    })

    await loginAsAdmin(page)
    await page.goto('/home')
    await page.waitForLoadState('networkidle')
    await expect(page).toHaveURL(/\/home/)

    // Abrir Tab 2 compartiendo el mismo BrowserContext (storage + BroadcastChannel)
    const secondPage = await context.newPage()

    await secondPage.goto('/home')
    await secondPage.waitForLoadState('networkidle')
    await expect(secondPage).toHaveURL(/\/home/)

    // Abrir menú de usuario en Tab 1 y cerrar sesión
    await page.locator('.MuiAvatar-root').first().click()
    await page.getByRole('button', { name: /Cerrar Sesión/i }).click()

    await expect(page).toHaveURL(/\/login/, { timeout: 15000 })
    await expect(secondPage.getByPlaceholder('tu-email@empresa.com')).toBeVisible({ timeout: 15000 })
    await expect(secondPage).toHaveURL('/login', { timeout: 15000 })

    expect(refreshCalls).toBe(0)

    const storedSessionTab2 = await secondPage.evaluate(() => localStorage.getItem('foundly_auth_session'))

    expect(storedSessionTab2).toBeNull()

    await secondPage.close()
  })
})
