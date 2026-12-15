import { randomUUID } from 'node:crypto'

import { expect, test } from './helpers/fixtures'
import { recordOperation } from './helpers/coverage-store'
import { liveGraphql } from './helpers/graphql'

const SEED_CHART = `
  mutation SeedDefaultChartOfAccounts {
    seedDefaultChartOfAccounts { accountsCreated journalsCreated alreadySeeded }
  }
`

const CREATE_PERIOD = `
  mutation CreateFiscalPeriod($input: FiscalPeriodInput!) {
    createFiscalPeriod(input: $input) { id name }
  }
`

const CREATE_ACCOUNT = `
  mutation CreateAccount($input: AccountInput!) {
    createAccount(input: $input) { id code name isActive }
  }
`

const UPDATE_ACCOUNT = `
  mutation UpdateAccount($input: UpdateAccountInput!) {
    updateAccount(input: $input) { id name }
  }
`

const GET_ACCOUNT = `
  query GetAccount($id: ID!) { account(id: $id) { id code name isActive } }
`

const DEACTIVATE_ACCOUNT = `
  mutation DeactivateAccount($accountId: ID!) {
    deactivateAccount(accountId: $accountId) { id isActive }
  }
`

const CREATE_JOURNAL = `
  mutation CreateJournal($input: JournalInput!) {
    createJournal(input: $input) { id code name type }
  }
`

const CREATE_ENTRY = `
  mutation CreateJournalEntry($input: JournalEntryInput!) {
    createJournalEntry(input: $input) { id status entryNumber exchangeRate }
  }
`

const POST_ENTRY = `
  mutation PostJournalEntry($entryId: ID!, $idempotencyKey: String!) {
    postJournalEntry(entryId: $entryId, idempotencyKey: $idempotencyKey) { id status postedAt }
  }
`

const GET_ENTRY = `
  query GetJournalEntry($id: ID!) { journalEntry(id: $id) { id status entryNumber } }
`

const REVERSE_ENTRY = `
  mutation ReverseJournalEntry($input: ReverseJournalEntryInput!) {
    reverseJournalEntry(input: $input) { originalEntryId reversalEntryId }
  }
`

const CANCEL_ENTRY = `
  mutation CancelJournalEntry($input: CancelJournalEntryInput!) {
    cancelJournalEntry(input: $input) { id status }
  }
`

const TRIAL = `
  query GetTrialBalance($asOf: DateTime!) {
    trialBalance(asOf: $asOf) { meta { balanced } totals { balanced } }
  }
`

const BALANCE_SHEET = `
  query GetBalanceSheet($asOf: DateTime!) { balanceSheet(asOf: $asOf) { meta { balanced } } }
`

const PROFIT_LOSS = `
  query GetProfitAndLoss($from: DateTime!, $to: DateTime!) {
    profitAndLoss(dateFrom: $from, dateTo: $to) { meta { balanced } }
  }
`

const GENERAL_LEDGER = `
  query GetGeneralLedger($from: DateTime!, $to: DateTime!) {
    generalLedger(dateFrom: $from, dateTo: $to, pageSize: 10) { meta { balanced } pagination { totalItems } }
  }
`

const DASHBOARD = `
  query GetAccountingDashboard($asOf: DateTime!, $from: DateTime!, $to: DateTime!) {
    accountingDashboard(asOf: $asOf, dateFrom: $from, dateTo: $to) { meta { balanced } }
  }
`

test.describe('Live accounting operations', () => {
  test('covers chart, accounts, journals, entries and reports', { tag: ['@op'] }, async () => {
    const marker = Date.now()
    const uuid = () => randomUUID()

    const seeded = await liveGraphql<{ seedDefaultChartOfAccounts: { accountsCreated: number } }>(
      SEED_CHART
    )

    recordOperation('SeedDefaultChartOfAccounts')
    expect(typeof seeded.seedDefaultChartOfAccounts.accountsCreated).toBe('number')

    await liveGraphql(CREATE_PERIOD, {
      input: { name: `E2E ${marker}`, startDate: '2026-01-01T00:00:00.000Z', endDate: '2026-12-31T00:00:00.000Z' }
    }).catch(() => undefined)

    const debit = await liveGraphql<{ createAccount: { id: string } }>(CREATE_ACCOUNT, {
      input: {
        code: `E2E-D-${marker}`,
        name: `E2E Debit ${marker}`,
        type: 'ASSET_CURRENT',
        normalSide: 'DEBIT'
      }
    })

    recordOperation('CreateAccount')
    expect(debit.createAccount.id).toBeTruthy()

    const credit = await liveGraphql<{ createAccount: { id: string } }>(CREATE_ACCOUNT, {
      input: {
        code: `E2E-C-${marker}`,
        name: `E2E Credit ${marker}`,
        type: 'EQUITY',
        normalSide: 'CREDIT'
      }
    })

    recordOperation('CreateAccount')
    expect(credit.createAccount.id).toBeTruthy()

    const updated = await liveGraphql<{ updateAccount: { name: string } }>(UPDATE_ACCOUNT, {
      input: { id: debit.createAccount.id, name: `E2E Debit ${marker} updated` }
    })

    recordOperation('UpdateAccount')
    expect(updated.updateAccount.name).toContain('updated')

    const account = await liveGraphql<{ account: { id: string; name: string } }>(GET_ACCOUNT, {
      id: debit.createAccount.id
    })

    recordOperation('GetAccount')
    expect(account.account.id).toBe(debit.createAccount.id)

    const journal = await liveGraphql<{ createJournal: { id: string } }>(CREATE_JOURNAL, {
      input: { code: `E2EJ-${marker}`, name: `E2E Journal ${marker}`, type: 'GENERAL' }
    })

    recordOperation('CreateJournal')
    expect(journal.createJournal.id).toBeTruthy()

    const now = new Date()
    const currentYear = now.getUTCFullYear()
    const activePostingDate = `${now.toISOString().slice(0, 10)}T00:00:00.000Z`
    const outOfPeriodDate = `${currentYear - 2}-01-15T00:00:00.000Z`

    const makeEntry = (suffix: string, postingDate = activePostingDate) =>
      liveGraphql<{ createJournalEntry: { id: string } }>(CREATE_ENTRY, {
        input: {
          journalId: journal.createJournal.id,
          postingDate,
          description: `E2E entry ${suffix} ${marker}`,
          exchangeRate: '54.3200',
          idempotencyKey: uuid(),
          source: 'MANUAL',
          lines: [
            { accountId: debit.createAccount.id, debitUsd: '10.0000', debitVes: '543.2000' },
            { accountId: credit.createAccount.id, creditUsd: '10.0000', creditVes: '543.2000' }
          ]
        }
      })

    // Negative fiscal-period guard (TICK-098 / REQ-N-001): posting outside an open period must fail
    const outOfPeriodEntry = await makeEntry('out-of-period', outOfPeriodDate)

    await expect(
      liveGraphql(POST_ENTRY, {
        entryId: outOfPeriodEntry.createJournalEntry.id,
        idempotencyKey: uuid()
      })
    ).rejects.toThrow(/No existe un período fiscal/i)

    const firstEntry = await makeEntry('reverse')

    recordOperation('CreateJournalEntry')
    expect(firstEntry.createJournalEntry.id).toBeTruthy()

    const posted = await liveGraphql<{ postJournalEntry: { id: string; status: string } }>(POST_ENTRY, {
      entryId: firstEntry.createJournalEntry.id,
      idempotencyKey: uuid()
    })

    recordOperation('PostJournalEntry')
    expect(posted.postJournalEntry.id).toBe(firstEntry.createJournalEntry.id)

    const readEntry = await liveGraphql<{ journalEntry: { id: string; status: string } }>(GET_ENTRY, {
      id: firstEntry.createJournalEntry.id
    })

    recordOperation('GetJournalEntry')
    expect(readEntry.journalEntry.id).toBe(firstEntry.createJournalEntry.id)

    const reversed = await liveGraphql<{ reverseJournalEntry: { reversalEntryId: string } }>(
      REVERSE_ENTRY,
      {
        input: {
          entryId: firstEntry.createJournalEntry.id,
          exchangeRate: '54.3200',
          idempotencyKey: uuid(),
          postingDate: activePostingDate,
          reason: 'E2E reversal'
        }
      }
    )

    recordOperation('ReverseJournalEntry')
    expect(reversed.reverseJournalEntry.reversalEntryId).toBeTruthy()

    const cancelable = await makeEntry('cancel')

    recordOperation('CreateJournalEntry')

    const canceled = await liveGraphql<{ cancelJournalEntry: { id: string; status: string } }>(
      CANCEL_ENTRY,
      {
        input: {
          entryId: cancelable.createJournalEntry.id,
          idempotencyKey: uuid(),
          reason: 'E2E cancellation'
        }
      }
    )

    recordOperation('CancelJournalEntry')
    expect(canceled.cancelJournalEntry.id).toBe(cancelable.createJournalEntry.id)

    const deactivated = await liveGraphql<{ deactivateAccount: { id: string; isActive: boolean } }>(
      DEACTIVATE_ACCOUNT,
      { accountId: debit.createAccount.id }
    )

    recordOperation('DeactivateAccount')
    expect(deactivated.deactivateAccount.id).toBe(debit.createAccount.id)

    const asOf = `${currentYear}-12-31T00:00:00.000Z`
    const from = `${currentYear}-01-01T00:00:00.000Z`

    const trial = await liveGraphql<{ trialBalance: { meta: { balanced: boolean } } }>(TRIAL, { asOf })

    recordOperation('GetTrialBalance')
    expect(typeof trial.trialBalance.meta.balanced).toBe('boolean')

    const balance = await liveGraphql<{ balanceSheet: { meta: { balanced: boolean } } }>(BALANCE_SHEET, {
      asOf
    })

    recordOperation('GetBalanceSheet')
    expect(typeof balance.balanceSheet.meta.balanced).toBe('boolean')

    const pnl = await liveGraphql<{ profitAndLoss: { meta: { balanced: boolean } } }>(PROFIT_LOSS, {
      from,
      to: asOf
    })

    recordOperation('GetProfitAndLoss')
    expect(typeof pnl.profitAndLoss.meta.balanced).toBe('boolean')

    const ledger = await liveGraphql<{ generalLedger: { pagination: { totalItems: number } } }>(
      GENERAL_LEDGER,
      { from, to: asOf }
    )

    recordOperation('GetGeneralLedger')
    expect(typeof ledger.generalLedger.pagination.totalItems).toBe('number')

    const dashboard = await liveGraphql<{ accountingDashboard: { meta: { balanced: boolean } } }>(
      DASHBOARD,
      { asOf, from, to: asOf }
    )

    recordOperation('GetAccountingDashboard')
    expect(typeof dashboard.accountingDashboard.meta.balanced).toBe('boolean')
  })
})
