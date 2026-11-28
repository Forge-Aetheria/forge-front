// BCV official-rate ingestion status (TICK-082)

export const GET_BCV_SYNC_STATUS_QUERY = `
  query GetBcvSyncStatus {
    bcvSyncStatus {
      enabled
      lastRunAt
      lastResult
      nextRunAt
      source
      rate
      stale
    }
  }
`

export const REFRESH_BCV_RATE_MUTATION = `
  mutation RefreshBcvRate {
    refreshBcvRate {
      rate
      source
      capturedAt
      effectiveDate
    }
  }
`
