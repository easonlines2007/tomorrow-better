import { eurosToCents } from './ledger.js'
import { financialBreakdown } from './reimbursements.js'

// Keep allocations against older expenses in the calculation of payment caps,
// but only show reimbursements of this period's expenses on the graph.
export function costTrend(ledger, period, breakdown = financialBreakdown(ledger, period)) {
  const { from, through } = period
  const { inPeriod, payments, summary } = breakdown
  const advances = new Set(inPeriod.map(row => row.id))
  const events = new Map()
  function event(day) {
    if (!events.has(day)) events.set(day, { spentCents: 0, frontedCents: 0, matchedCents: 0, careMinutes: 0 })
    return events.get(day)
  }
  for (const row of ledger.expenses) {
    if (row.day < from || row.day > through) continue
    const entry = event(row.day)
    entry.spentCents += row.amountCents
    if (advances.has(row.id)) entry.frontedCents += row.amountCents
  }
  for (const row of ledger.care) {
    if (row.day >= from && row.day <= through) event(row.day).careMinutes += row.careMinutes
  }
  for (const match of ledger.matches) {
    const cents = summary.matched.get(match.id)
    if (cents && advances.has(match.expenseId)) event(payments.get(match.paymentId).day).matchedCents += cents
  }
  const totals = { spentCents: 0, frontedCents: 0, matchedCents: 0, careMinutes: 0 }
  return [...events.keys()].sort().map(day => {
    const entry = events.get(day)
    for (const key of Object.keys(totals)) totals[key] += entry[key]
    return { day, ...totals, netCents: totals.frontedCents - totals.matchedCents }
  })
}

export function careValueCents(minutes, hourlyEuros) {
  const product = minutes * eurosToCents(hourlyEuros)
  if (!Number.isSafeInteger(product) || product < 0) throw new RangeError('Invalid care duration or rate')
  return Math.round(product / 60)
}
