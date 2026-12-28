import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildOperationalQuery,
  createRequestGuard,
  formatCanonicalEfficiency,
} from '../src/lib/requestGuard.ts'

test('createRequestGuard aborts previous request and rejects stale out-of-order responses', () => {
  const guard = createRequestGuard()
  const reqDateA = guard.next()
  assert.equal(reqDateA.isLatest(), true)
  assert.equal(reqDateA.signal.aborted, false)

  // User quickly switches to Date B before Date A responds
  const reqDateB = guard.next()
  assert.equal(reqDateA.signal.aborted, true)
  assert.equal(reqDateA.isLatest(), false)
  assert.equal(reqDateB.signal.aborted, false)
  assert.equal(reqDateB.isLatest(), true)

  // Simulate Date A resolving AFTER Date B started -> must be discarded
  const committed = []
  if (reqDateB.isLatest()) committed.push('dateB')
  if (reqDateA.isLatest()) committed.push('dateA')
  assert.deepEqual(committed, ['dateB'])

  // Explicit abort invalidates active request (e.g., unmount)
  guard.abort()
  assert.equal(reqDateB.signal.aborted, true)
  assert.equal(reqDateB.isLatest(), false)
})

test('formatCanonicalEfficiency distinguishes real 0% from unavailable data', () => {
  assert.equal(formatCanonicalEfficiency(70, true), '70.0%')
  assert.equal(formatCanonicalEfficiency(0, true), '0.0%')
  assert.equal(formatCanonicalEfficiency(null, false), 'Sem dados')
  assert.equal(formatCanonicalEfficiency(0, false), 'Sem dados')
  assert.equal(formatCanonicalEfficiency(undefined, undefined), 'Sem dados')
  assert.equal(formatCanonicalEfficiency(NaN, true), 'Sem dados')
})

test('buildOperationalQuery encodes target_date, dateKey, and planta consistently', () => {
  assert.equal(buildOperationalQuery({}), '')
  assert.equal(
    buildOperationalQuery({ targetDate: '2026-12-20', planta: 'Ananindeua' }),
    '?target_date=2026-12-20&planta=Ananindeua'
  )
  assert.equal(
    buildOperationalQuery({ targetDate: '2026-12-20', planta: 'CNN', dateKey: 'date' }),
    '?date=2026-12-20&planta=CNN'
  )
  assert.equal(buildOperationalQuery({ targetDate: '2026-12-20', planta: '' }), '?target_date=2026-12-20')
})
