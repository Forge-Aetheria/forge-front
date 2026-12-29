import assert from 'node:assert/strict'
import test from 'node:test'

import { formatRifInput } from './rifInput'

test('formats progressively as the RIF is typed or shortened', () => {
  assert.equal(formatRifInput(''), '')
  assert.equal(formatRifInput('j'), 'J')
  assert.equal(formatRifInput('J2'), 'J-2')
  assert.equal(formatRifInput('J29889183'), 'J-29889183')
  assert.equal(formatRifInput('J298891831'), 'J-29889183-1')
  assert.equal(formatRifInput('J-29889183-'), 'J-29889183')
})

test('normalizes pasted text, stripping separators and letters after the prefix', () => {
  assert.equal(formatRifInput('j-29889183-1'), 'J-29889183-1')
  assert.equal(formatRifInput('  g / 200a.003b03_7  '), 'G-20000303-7')
  assert.equal(formatRifInput('v12345678'), 'V-12345678')
})

test('preserves invalid prefixes or missing prefixes for validation feedback', () => {
  assert.equal(formatRifInput('x-12345678'), 'X-12345678')
  assert.equal(formatRifInput('12345678'), '12345678')
})

test('caps pasted digits and handles long or malformed input', () => {
  assert.equal(formatRifInput('j-298891831' + '9'.repeat(10000)), 'J-29889183-1')
  assert.equal(formatRifInput(' ! 🧾 - / _ '), '')
})
