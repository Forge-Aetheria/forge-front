import { expect, test, type APIRequestContext } from '@playwright/test'

const accessCookie = 'foundly_access_token'
const refreshCookie = 'foundly_refresh_token'
const indicatorCookie = 'foundly_session_active'
const protectedPath = '/home?tab=overview&filter=open%20items'
const restorePath = '/api/auth/refresh-redirect'

function expectProtectedTarget(target: string | null | undefined) {
  const url = new URL(target || '/', 'http://localhost')

  expect(url.pathname).toBe('/home')
  expect([...url.searchParams]).toEqual([['tab', 'overview'], ['filter', 'open items']])
}

function accessToken(expiresAt: number) {
  const payload = Buffer.from(JSON.stringify({ sub: 'restore-user', exp: expiresAt })).toString('base64url')

  return `eyJhbGciOiJIUzI1NiJ9.${payload}.initial-fixture`
}

async function seedSession(request: APIRequestContext, refreshToken = 'restore-valid', expiresIn = 3600) {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn
  const token = accessToken(expiresAt)

  const response = await request.post('/api/auth/session', {
    data: { accessToken: token, refreshToken, expiresIn: 3600 }
  })

  expect(response.ok()).toBe(true)

  return { accessToken: token, expiresAt, expiresIn, tokenType: 'bearer', refreshToken: '' }
}

test('TICK-101: reloading a protected URL restores expired cookies and client state without visiting login', async ({
  page,
  context
}) => {
  const original = await seedSession(context.request)

  await page.goto(protectedPath)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('foundly_auth_session'))).toContain(original.accessToken)

  const expired = { ...original, accessToken: accessToken(1), expiresAt: 1 }
  const baseURL = new URL(page.url()).origin

  await context.addCookies([{ name: accessCookie, value: expired.accessToken, url: baseURL, httpOnly: true }])
  await page.evaluate(session => localStorage.setItem('foundly_auth_session', JSON.stringify(session)), expired)

  const navigations: string[] = []
  let refreshPosts = 0

  page.on('request', request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      navigations.push(new URL(request.url()).pathname)
    }

    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/auth/refresh') {
      refreshPosts += 1
    }
  })

  await page.reload()
  await expect(page).toHaveURL(url =>
    url.pathname === '/home' && url.searchParams.get('tab') === 'overview' && url.searchParams.get('filter') === 'open items'
  )
  expectProtectedTarget(page.url())

  const cookies = await context.cookies()

  expect(cookies.find(cookie => cookie.name === accessCookie)).toMatchObject({ httpOnly: true, path: '/' })
  expect(cookies.find(cookie => cookie.name === refreshCookie)).toMatchObject({
    value: 'restore-rotated',
    path: '/api/auth',
    httpOnly: true,
    sameSite: 'Lax'
  })
  expect(cookies.find(cookie => cookie.name === indicatorCookie)).toMatchObject({ value: '1', path: '/', httpOnly: true })
  expect((await context.cookies(page.url())).some(cookie => cookie.name === refreshCookie)).toBe(false)

  const rotatedAccess = cookies.find(cookie => cookie.name === accessCookie)!.value

  expect(rotatedAccess).not.toBe(expired.accessToken)

  const cookieSessionResponse = await context.request.get('/api/auth/session')
  const cookieSession = await cookieSessionResponse.json()

  expect(cookieSessionResponse.headers()['cache-control']).toContain('no-store')
  expect(cookieSession).toMatchObject({ accessToken: rotatedAccess })
  expect(cookieSession).not.toHaveProperty('refreshToken')
  await expect.poll(async () => {
    return page.evaluate(() => JSON.parse(localStorage.getItem('foundly_auth_session') || 'null'))
  }).toMatchObject({ accessToken: rotatedAccess, refreshToken: '' })

  expect(navigations).toContain(restorePath)
  expect(navigations).not.toContain('/login')
  expect(refreshPosts).toBe(0)
})

test('TICK-101: anonymous protected routes retain the query and public auth pages remain available', async ({ request }) => {
  const response = await request.get(protectedPath, { maxRedirects: 0 })

  expect(response.status()).toBe(307)

  const login = new URL(response.headers().location, response.url())

  expect(login.pathname).toBe('/login')
  expectProtectedTarget(login.searchParams.get('redirectTo'))

  await seedSession(request, 'restore-valid', -10)

  for (const pathname of ['/register', '/forgot-password', '/verify-email', '/reset-password']) {
    const publicResponse = await request.get(pathname, { maxRedirects: 0 })

    expect(publicResponse.status(), pathname).toBe(200)
  }

  const rootResponse = await request.get('/', { maxRedirects: 0 })
  const restore = new URL(rootResponse.headers().location, rootResponse.url())

  expect(restore.pathname).toBe(restorePath)
  expect(restore.searchParams.get('redirectTo')).toBe('/home')

  const loginResponse = await request.get('/login', { params: { redirectTo: protectedPath }, maxRedirects: 0 })
  const loginRestore = new URL(loginResponse.headers().location, loginResponse.url())

  expect(loginRestore.pathname).toBe(restorePath)
  expectProtectedTarget(loginRestore.searchParams.get('redirectTo'))
})

test('TICK-101: the restore route rejects external and recursive return destinations', async ({ request }) => {
  await seedSession(request)

  for (const redirectTo of ['//evil.example', '/\\evil.example', '/login?reason=loop', '/api/auth/refresh-redirect', '/%6cogin']) {
    const response = await request.get(restorePath, { params: { redirectTo }, maxRedirects: 0 })

    expect(response.status()).toBe(307)
    expect(new URL(response.headers().location).pathname, redirectTo).toBe('/home')
    expect(new URL(response.headers().location).origin).toBe(new URL(response.url()).origin)
    expect(response.headers()['cache-control']).toContain('no-store')
  }
})

for (const refreshToken of ['restore-rejected', '']) {
  test(`TICK-101: clears all auth cookies when refresh is ${refreshToken ? 'rejected' : 'missing'}`, async ({ request }) => {
    await seedSession(request, refreshToken, -10)

    const response = await request.get(restorePath, { params: { redirectTo: protectedPath }, maxRedirects: 0 })
    const login = new URL(response.headers().location)

    expect(response.status()).toBe(307)
    expect(login.pathname).toBe('/login')
    expectProtectedTarget(login.searchParams.get('redirectTo'))

    const cookies = (await request.storageState()).cookies

    expect(cookies.filter(cookie => [accessCookie, refreshCookie, indicatorCookie].includes(cookie.name))).toEqual([])
    expect((await request.get(login.href, { maxRedirects: 0 })).status()).toBe(200)
  })
}

test('TICK-101: a transient refresh failure reaches login once and retains the refresh session', async ({ request }) => {
  await seedSession(request, 'restore-unavailable', -10)

  const response = await request.get(protectedPath, { maxRedirects: 3 })
  const login = new URL(response.url())

  expect(response.status()).toBe(200)
  expect(login.pathname).toBe('/login')
  expect(login.searchParams.get('reason')).toBe('auth_unavailable')
  expectProtectedTarget(login.searchParams.get('redirectTo'))

  const cookies = (await request.storageState()).cookies

  expect(cookies.find(cookie => cookie.name === refreshCookie)?.value).toBe('restore-unavailable')
  expect(cookies.find(cookie => cookie.name === indicatorCookie)?.value).toBe('1')
})
