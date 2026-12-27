'use client'

import { useCallback, useEffect, useState } from 'react'

import {
  fetchActiveBcvRate,
  fetchBcvSyncStatus,
  subscribeBcvRateInvalidation
} from '@/services/bcvService'

export interface BcvRateInfo {
  rate: number
  isLoading: boolean
  isFallback: boolean
  isMissing: boolean
  isStale: boolean
  syncEnabled: boolean | null
  source: string
  refresh: () => void
}

const EMPTY_STATE: Omit<BcvRateInfo, 'refresh'> = {
  rate: 0,
  isLoading: true,
  isFallback: false,
  isMissing: false,
  isStale: false,
  syncEnabled: null,
  source: ''
}

export const useBcvRateInfo = (): BcvRateInfo => {
  const [state, setState] = useState(EMPTY_STATE)
  const [request, setRequest] = useState(0)

  useEffect(() => {
    let active = true

    setState(prev => ({ ...prev, isLoading: true }))

    Promise.all([
      fetchActiveBcvRate({ force: request > 0 }),
      fetchBcvSyncStatus({ force: request > 0 })
    ])
      .then(([result, status]) => {
        if (!active) return

        const isStale = status ? status.stale : false
        const syncEnabled = status ? status.enabled : null

        if (result.ok) {
          setState({
            rate: result.data.rate,
            isLoading: false,
            isFallback: Boolean(result.data.isFallback),
            isMissing: false,
            isStale,
            syncEnabled,
            source: result.data.source
          })
        } else {
          setState({
            rate: 0,
            isLoading: false,
            isFallback: false,
            isMissing: true,
            isStale,
            syncEnabled,
            source: ''
          })
        }
      })
      .catch(() => {
        if (!active) return
        setState({ ...EMPTY_STATE, isLoading: false, isMissing: true })
      })

    return () => {
      active = false
    }
  }, [request])

  const refresh = useCallback(() => setRequest(value => value + 1), [])

  useEffect(() => subscribeBcvRateInvalidation(refresh), [refresh])

  return { ...state, refresh }
}

export const useBcvRate = (): number => useBcvRateInfo().rate
