import { HttpResponse } from 'msw'
import { gql } from '../graphql'
import { testStore } from '../store/testStore'

export const authHandlers = [
  gql.mutation('SignIn', ({ variables }) => {
    const { input } = variables as { input: { email?: string; password?: string } }

    if (input.email === 'invalid@forge.test' || input.password === 'wrong-password') {
      return HttpResponse.json({
        errors: [{ message: 'Credenciales inválidas', extensions: { code: 'UNAUTHENTICATED' } }]
      })
    }

    return HttpResponse.json({
      data: {
        signIn: {
          accessToken: 'mock-access-token-jwt-test',
          refreshToken: 'mock-refresh-token-jwt-test',
          expiresIn: 3600,
          tokenType: 'Bearer',
          user: {
            id: testStore.currentUser.id,
            email: input.email || testStore.currentUser.email,
            nombre: testStore.currentUser.nombre,
            rol: testStore.currentUser.rol,
            tenantId: testStore.currentUser.tenantId,
            tenantName: testStore.currentUser.tenantName
          }
        }
      }
    })
  }),

  gql.query('Me', () => {
    return HttpResponse.json({
      data: {
        me: {
          id: testStore.currentUser.id,
          email: testStore.currentUser.email,
          name: testStore.currentUser.nombre,
          phone: testStore.currentUser.telefono ?? null,
          avatarUrl: testStore.currentUser.avatarUrl ?? null,
          role: testStore.currentUser.rol,
          roles: [testStore.currentUser.rol],
          tenantId: testStore.currentUser.tenantId,
          tenantName: testStore.currentUser.tenantName,
          tenantSlug: 'forge-demo',
          lastLoginAt: null,
          createdAt: '2026-01-01T00:00:00.000Z'
        }
      }
    })
  }),

  gql.mutation('UpdateMyProfile', ({ variables }) => {
    const { input } = variables as { input: any }
    if (input.nombre) testStore.currentUser.nombre = input.nombre
    if (input.telefono) testStore.currentUser.telefono = input.telefono

    return HttpResponse.json({
      data: {
        updateMyProfile: {
          profile: {
            ...testStore.currentUser,
            status: 'ACTIVO'
          }
        }
      }
    })
  }),

  gql.mutation('RefreshSession', ({ variables }) => {
    const { input } = (variables || {}) as { input?: { refreshToken?: string } }

    if (input?.refreshToken === 'revoked-refresh-token') {
      return HttpResponse.json({
        errors: [{ message: 'Sesión revocada', extensions: { code: 'UNAUTHENTICATED' } }]
      })
    }

    return HttpResponse.json({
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
  }),

  gql.mutation('SignOut', () => {
    return HttpResponse.json({
      data: {
        signOut: true
      }
    })
  }),

  gql.query('GetTenantOnboardingStatus', () => {
    return HttpResponse.json({
      data: {
        myTenantOnboardingStatus: {
          isCompleted: true,
          completedAt: '2026-01-01T00:00:00.000Z'
        }
      }
    })
  }),

  gql.query('GetMyTenantOnboardingStatus', () => {
    return HttpResponse.json({
      data: {
        myTenantOnboardingStatus: {
          tenantId: testStore.currentUser.tenantId,
          onboardingCompleted: true,
          onboardingCompletedAt: '2026-01-01T00:00:00.000Z'
        }
      }
    })
  }),

  gql.query('GetMyPermissions', () => {
    return HttpResponse.json({
      data: {
        myPermissions: []
      }
    })
  }),

  gql.query('GetTenantLicense', () => {
    return HttpResponse.json({
      data: {
        tenantLicense: {
          tenantId: testStore.currentUser.tenantId,
          plan: 'PRO',
          status: 'ACTIVE',
          activeModules: [
            'INVENTORY',
            'SALES',
            'CASH_REGISTER',
            'ACCOUNTING',
            'PURCHASES',
            'POS'
          ]
        }
      }
    })
  }),

  gql.query('GetTenantOnboarding', () => {
    return HttpResponse.json({
      data: {
        tenantOnboarding: {
          isCompleted: true,
          currentStep: 'COMPLETED',
          fiscalData: {
            rif: 'J-12345678-0',
            legalName: testStore.currentUser.tenantName,
            commercialName: testStore.currentUser.tenantName
          }
        }
      }
    })
  })
]
