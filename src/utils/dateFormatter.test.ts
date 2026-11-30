import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { formatDate, formatDateTime, formatTime } from './dateFormatter'

const ISO = '2026-11-28T23:00:20.936Z'

describe('formatDateTime (shared formatter)', () => {
  it('formats ISO strings in the default Caracas zone', () => {
    assert.equal(formatDateTime(ISO), '28/11/2026 19:00')
  })

  it('supports seconds and a custom timezone', () => {
    assert.equal(formatDateTime(ISO, { includeSeconds: true }), '28/11/2026 19:00:20')
    assert.equal(formatDateTime(ISO, { zone: 'UTC' }), '28/11/2026 23:00')
  })

  it('accepts Date and epoch millis', () => {
    const date = new Date(ISO)

    assert.equal(formatDateTime(date), '28/11/2026 19:00')
    assert.equal(formatDateTime(date.getTime()), '28/11/2026 19:00')
  })

  it('returns the fallback for empty or invalid input', () => {
    assert.equal(formatDateTime(null), '—')
    assert.equal(formatDateTime(undefined), '—')
    assert.equal(formatDateTime(''), '—')
    assert.equal(formatDateTime('not-a-date'), 'not-a-date')
    assert.equal(formatDateTime(null, { fallback: 'N/D' }), 'N/D')
  })

  it('preserves legacy already-formatted strings', () => {
    assert.equal(formatDateTime('28/11/2026, 7:00 p. m.'), '28/11/2026, 7:00 p. m.')
  })
})

describe('formatDate (shared formatter)', () => {
  it('renders date only in the default timezone', () => {
    assert.equal(formatDate(ISO), '28/11/2026')
  })

  it('returns the fallback for empty input', () => {
    assert.equal(formatDate(null), '—')
  })
})

describe('formatTime (shared formatter)', () => {
  it('renders time only in the default timezone', () => {
    assert.equal(formatTime(ISO), '19:00')
  })

  it('supports seconds', () => {
    assert.equal(formatTime(ISO, { includeSeconds: true }), '19:00:20')
  })

  it('accepts Date and epoch millis', () => {
    const date = new Date(ISO)

    assert.equal(formatTime(date), '19:00')
    assert.equal(formatTime(date.getTime()), '19:00')
  })

  it('returns the fallback for empty or invalid input', () => {
    assert.equal(formatTime(null), '—')
    assert.equal(formatTime(''), '—')
  })
})
