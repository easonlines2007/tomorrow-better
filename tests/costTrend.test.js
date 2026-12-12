import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyLedger } from '../src/ledger/ledger.js'
import { applicationTimeline } from '../src/ledger/timeline.js'
import { financialSummary, suggestedLinks } from '../src/ledger/reimbursements.js'
import { costTrend, careValueCents } from '../src/ledger/costTrend.js'

const period = { from: '2026-11-01', through: '2026-11-30' }
const cash = { id: 'a', day: '2026-11-02', decisionDay: '2026-11-20', outcome: 'approved', kind: 'cash' }
const ledger = {
  ...emptyLedger,
  applications: [cash, { ...cash, id: 'b', kind: 'service', serviceDay: '2026-11-25' }],
  expenses: [
    { id: 'late', day: '2026-11-25', amountCents: 500 },
    { id: 'trip', day: '2026-11-22', amountCents: 2000 },
    { id: 'care', day: '2026-11-03', amountCents: 8000 },
  ],
  links: [
    { expenseId: 'trip', applicationId: 'a' }, { expenseId: 'care', applicationId: 'a' },
    { expenseId: 'care', applicationId: 'b' }, { expenseId: 'late', applicationId: 'a' },
  ],
  payments: [{ id: 'p', applicationId: 'a', day: '2026-11-25', amountCents: 6000 }],
  matches: [{ id: 'one', expenseId: 'care', paymentId: 'p', amountCents: 6000 }],
  care: [{ day: '2026-11-22', careMinutes: 240 }],
}

test('daily cumulative amounts separate all spending, waiting costs and allocated payments', () => {
  const points = costTrend(ledger, period)
  assert.deepEqual(points.map(row => [row.day, row.netCents]), [
    ['2026-11-03', 8000], ['2026-11-22', 10000], ['2026-11-25', 4000],
  ])
  assert.deepEqual(points.at(-1), { day: '2026-11-25', spentCents: 10500,
    frontedCents: 10000, matchedCents: 6000, netCents: 4000, careMinutes: 240 })
  assert.deepEqual(costTrend(emptyLedger, period), [])
  assert.equal(costTrend({ ...ledger, links: [] }, period).at(-1).spentCents, 10500)
  assert.equal(costTrend({ ...ledger, matches: [] }, period).at(-1).netCents, 10000)
})

test('filters and corrections preserve payment caps and agree with the clinic summary', () => {
  const corrected = { ...ledger, matches: [
    { ...ledger.matches[0], amountCents: 5500 },
    { id: 'two', expenseId: 'trip', paymentId: 'p', amountCents: 2000 },
  ] }
  const range = { ...period, from: '2026-11-22' }
  assert.equal(costTrend(corrected, range).at(-1).netCents, 1500)
  assert.equal(costTrend(corrected, { ...period, through: '2026-11-24' }).at(-1).netCents, 10000)
  for (const data of [ledger, corrected, { ...ledger, payments: [{ ...ledger.payments[0], amountCents: 3000 }] }]) {
    for (const filter of [period, range, { ...period, through: '2026-11-22' }]) {
      const row = costTrend(data, filter).at(-1)
      const totals = financialSummary(data, filter)
      for (const key of ['frontedCents', 'matchedCents', 'netCents', 'careMinutes']) assert.equal(row[key], totals[key])
    }
  }
})

test('suggestions require confirmation and exclude the first payment or service day', () => {
  const unlinked = { ...ledger, links: [] }
  assert.deepEqual(suggestedLinks(ledger, period), [])
  assert.deepEqual(suggestedLinks(unlinked, { ...period, from: '2026-11-20' })
    .map(({ expense, application }) => [expense.id, application.id]), [['trip', 'a'], ['trip', 'b']])
  assert.equal(financialSummary(unlinked).frontedCents, 0)
})

test('care estimate rounds once in cents and rejects invalid rates', () => {
  assert.equal(careValueCents(240, '12,50'), 5000)
  assert.equal(careValueCents(30, '1.01'), 51)
  for (const value of ['0', '1.003', '-4', '', 'abc']) assert.throws(() => careValueCents(30, value), RangeError)
})

test('60-day reference uses the decision, independent of receipt date', () => {
  const day = '2026-01-01'
  const application = { ...cash, day, decisionDay: '2026-03-02' }
  const result = end => applicationTimeline(application, [], end)
  assert.equal(result('2026-03-01').targetStatus, 'pending')
  assert.equal(result('2026-04-01').targetStatus, 'met')
  assert.equal(result('2026-04-01').arrivalDays, 90)
  assert.equal(applicationTimeline({ ...application, decisionDay: null }, [], '2026-03-03').targetStatus, 'over')
})
