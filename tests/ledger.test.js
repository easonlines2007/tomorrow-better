import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyLedger, eurosToCents } from '../src/ledger/ledger.js'
import { financialSummary } from '../src/ledger/reimbursements.js'
import { applicationTimeline } from '../src/ledger/timeline.js'

test('calendar-based advances count shared expenses once and apply capped cash receipts', () => {
  const application = { id: 'a', kind: 'cash', day: '2026-05-02', outcome: 'approved', decisionDay: '2026-05-20' }
  const ledger = {
    ...emptyLedger, applications: [application, { ...application, id: 'b' }],
    expenses: [{ id: 'therapy', day: '2026-05-03', amountCents: 8000 },
      { id: 'travel', day: '2026-05-22', amountCents: 2000 }, { id: 'later', day: '2026-05-25', amountCents: 9500 }],
    care: [{ day: '2026-05-22', careMinutes: 240 }],
    payments: [{ id: 'receipt', applicationId: 'a', day: '2026-05-25', amountCents: 6000 }],
    links: [{ expenseId: 'therapy', applicationId: 'a' }, { expenseId: 'therapy', applicationId: 'b' },
      { expenseId: 'travel', applicationId: 'a' }, { expenseId: 'later', applicationId: 'a' }],
    matches: [{ id: 'match', expenseId: 'therapy', paymentId: 'receipt', amountCents: 6000 }],
  }
  const timeline = applicationTimeline(application, ledger.payments, '2026-05-27')
  assert.equal(timeline.decisionDays, 18)
  assert.equal(timeline.arrivalDays, 23)
  const result = financialSummary(ledger)
  assert.deepEqual([result.frontedCents, result.matchedCents, result.netCents, result.careMinutes], [10000, 6000, 4000, 240])
  const corrected = financialSummary({ ...ledger, payments: [{ ...ledger.payments[0], amountCents: 5000 }] })
  assert.equal(corrected.netCents, 5000)
  const text = financialSummary({ ...ledger, matches: [] })
  assert.equal(text.unmatchedCents, 6000)
  assert.equal(text.netCents, 10000)
  assert.equal(financialSummary(ledger, { from: '2026-05-22' }).netCents, 2000)
  assert.equal(eurosToCents('20,01'), 2001)
  assert.throws(() => eurosToCents('20.001'), RangeError)
})
