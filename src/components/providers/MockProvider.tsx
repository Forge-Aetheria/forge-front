'use client'

import { useEffect, useState, type ReactNode } from 'react'

interface MockProviderProps {
  children: ReactNode
}

const IS_E2E_MOCK_ENABLED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_ENABLE_E2E_MOCKS === 'true'

export const MockProvider = ({ children }: MockProviderProps) => {
  const [mockReady, setMockReady] = useState(!IS_E2E_MOCK_ENABLED)

  useEffect(() => {
    if (IS_E2E_MOCK_ENABLED && typeof window !== 'undefined') {
      import('@/mocks/browser')
        .then(({ worker }) => {
          return worker.start({
            onUnhandledFrame: 'bypass',
            serviceWorker: {
              url: '/mockServiceWorker.js'
            }
          })
        })
        .then(() => {
          setMockReady(true)
        })
        .catch(err => {
          console.error('[MockProvider] Error iniciando MSW:', err)
          setMockReady(true)
        })
    }
  }, [])

  if (!mockReady) {
    return null
  }

  return <>{children}</>
}

export default MockProvider
