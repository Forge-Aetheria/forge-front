'use client'

// React Imports
import { createContext, useContext, useEffect, useRef, useState, useMemo, type ReactNode } from 'react'

import { useRouter } from 'next/navigation'

// Type Imports
import type { AuthState, IniciarSesionInput } from '@/types/authTypes'
import { authService } from '@/services/authService'
import { settingsService } from '@/services/settingsService'
import {
  isPublicAuthPath,
  notifySessionExpired,
  requestSessionRefresh,
  subscribeSessionExpired,
  subscribeSessionRefreshed
} from '@/libs/authSessionCoordinator'
import { broadcastSessionRefreshed, subscribeAuthBroadcast } from '@/libs/authBroadcast'
import {
  createSessionLifecycleController,
  resolveInitialSession,
  type SessionLifecycleController
} from '@/libs/authSessionLifecycle'

interface AuthProviderState extends AuthState {
  signedOutInAnotherTab?: boolean
}

interface AuthContextType extends AuthProviderState {
  permissions: string[]
  activeModules: string[]
  hasPermission: (permission: string) => boolean
  hasModule: (module: string) => boolean
  signIn: (input: IniciarSesionInput) => Promise<{ success: boolean; error?: string }>
  signOut: () => Promise<void>
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const router = useRouter()

  const [state, setState] = useState<AuthProviderState>({
    user: null,
    session: null,
    isLoading: true,
    isAuthenticated: false
  })

  const [permissions, setPermissions] = useState<string[]>([])
  const [activeModules, setActiveModules] = useState<string[]>([])
  const lifecycleControllerRef = useRef<SessionLifecycleController | null>(null)

  const hasPermission = (perm: string): boolean => permissions.includes(perm)

  const hasModule = (module: string): boolean => activeModules.includes(module)

  const hydrateAccess = async () => {
    const [perms, license] = await Promise.allSettled([
      settingsService.getMyPermissions(),
      settingsService.getTenantLicense()
    ])

    if (perms.status === 'fulfilled') {
      setPermissions(perms.value)
    }

    if (license.status === 'fulfilled') {
      setActiveModules(license.value.activeModules)
    }
  }

  // Cargar sesión existente al montar
  useEffect(() => {
    let isMounted = true

    const initializeAuth = async () => {
      try {
        const storedSession = authService.getStoredSession()
        const cookieSession = await authService.readCookieSession()
        const isMockMode = process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS === 'true'

        if (!isMounted) return

        if (cookieSession) {
          await authService.saveSession(cookieSession, { skipCookieSync: true })

          if (storedSession?.accessToken !== cookieSession.accessToken) {
            broadcastSessionRefreshed(cookieSession)
          }
        }

        const mockSession = !cookieSession && isMockMode && window.location.pathname !== '/login'
          ? await resolveInitialSession({
              getStoredSession: () => authService.getStoredSession(),
              getStoredUser: () => authService.getStoredUser(),
              refreshSession: () => authService.refreshSession()
            })
          : null

        const session = cookieSession ?? mockSession?.session

        if (!session) {
          if (isMounted) {
            setState({
              user: null,
              session: null,
              isLoading: false,
              isAuthenticated: false
            })
          }

          return
        }

        if (isMounted) {
          setState({
            user: storedSession?.accessToken === session.accessToken
              ? authService.getStoredUser()
              : mockSession?.user ?? null,
            session,
            isLoading: false,
            isAuthenticated: true
          })
        }

        // Refrescar usuario en segundo plano siempre que haya sesión para mantener sincronizados roles y perfil
        authService
          .me()
          .then(freshUser => {
            if (freshUser && isMounted) {
              setState(prev => ({ ...prev, user: freshUser }))
            }
          })
          .catch(() => {})

        if (isMounted) {
          hydrateAccess().catch(() => {})
        }
      } catch (err) {
        console.error('Error al inicializar sesión:', err)

        if (isMounted) {
          setState({
            user: null,
            session: null,
            isLoading: false,
            isAuthenticated: false
          })
        }
      }
    }

    initializeAuth()

    return () => {
      isMounted = false
    }
  }, [])

  // Resetear estado de React ante expiración irrecuperable emitida por graphqlClient (TICK-099)
  useEffect(() => {
    const unsubscribeExpired = subscribeSessionExpired(() => {
      lifecycleControllerRef.current?.stop()
      setPermissions([])
      setActiveModules([])
      setState({
        user: null,
        session: null,
        isLoading: false,
        isAuthenticated: false
      })
    })

    const unsubscribeRefreshed = subscribeSessionRefreshed(refreshedSession => {
      setState(prev => (prev.isAuthenticated && !prev.isLoading ? { ...prev, session: refreshedSession } : prev))
    })

    return () => {
      unsubscribeExpired()
      unsubscribeRefreshed()
    }
  }, [])

  // Renovación proactiva, verificación en visibilitychange/online y sincronización cross-tab (TICK-100)
  useEffect(() => {
    if (!state.isAuthenticated) {
      lifecycleControllerRef.current?.stop()
      lifecycleControllerRef.current = null

      return
    }

    const controller = createSessionLifecycleController({
      requestRefresh: () => requestSessionRefresh(),
      getStoredSession: () => authService.getStoredSession(),
      onSessionUpdated: updatedSession => {
        setState(prev => (prev.isAuthenticated ? { ...prev, session: updatedSession } : prev))
      },
      onSessionExpired: () => {
        notifySessionExpired()
      },
      onRemoteSignOut: () => {
        controller.stop()
        setPermissions([])
        setActiveModules([])
        setState({
          user: null,
          session: null,
          isLoading: false,
          isAuthenticated: false,
          signedOutInAnotherTab: true
        })

        if (typeof window !== 'undefined' && !isPublicAuthPath(window.location.pathname || '')) {
          router.replace('/login')
        }
      }
    })

    lifecycleControllerRef.current = controller

    const onVisibilityChange = () => controller.handleVisibilityChange()
    const onOnline = () => controller.handleOnline()
    const unsubscribeBroadcast = subscribeAuthBroadcast(event => controller.handleRemoteEvent(event))

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('online', onOnline)

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', onOnline)
      unsubscribeBroadcast()
      controller.stop()

      if (lifecycleControllerRef.current === controller) {
        lifecycleControllerRef.current = null
      }
    }
  }, [state.isAuthenticated, router])

  // Reprogramar el timer proactivo cada vez que cambia expiresAt de la sesión activa
  useEffect(() => {
    if (state.isAuthenticated && state.session) {
      lifecycleControllerRef.current?.syncSession(state.session)
    } else {
      lifecycleControllerRef.current?.syncSession(null)
    }
  }, [state.isAuthenticated, state.session])

  const signIn = async (input: IniciarSesionInput) => {
    setState(prev => ({ ...prev, isLoading: true }))

    const result = await authService.signIn(input)

    if (result.data) {
      setState({
        user: result.data.user,
        session: result.data.session,
        isLoading: false,
        isAuthenticated: true
      })

      await hydrateAccess().catch(() => {})

      return { success: true }
    }

    setState(prev => ({ ...prev, isLoading: false }))

    return { success: false, error: result.error }
  }

  const signOut = async () => {
    lifecycleControllerRef.current?.stop()
    setState(prev => ({ ...prev, isLoading: true }))
    await authService.signOut()
    setPermissions([])
    setActiveModules([])
    setState({
      user: null,
      session: null,
      isLoading: false,
      isAuthenticated: false
    })
    router.push('/login')
  }

  const refreshUser = async () => {
    const freshUser = await authService.me()

    if (freshUser) {
      setState(prev => ({ ...prev, user: freshUser }))
    }

    await hydrateAccess().catch(() => {})
  }

  const value = useMemo(
    () => ({
      ...state,
      permissions,
      activeModules,
      hasPermission,
      hasModule,
      signIn,
      signOut,
      refreshUser
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state, permissions, activeModules]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext)

  if (!context) {
    throw new Error('useAuth debe ser utilizado dentro de un AuthProvider')
  }

  return context
}
