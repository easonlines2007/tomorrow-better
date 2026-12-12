import { sumLedger } from './ledger.js'
import { applicationTimeline } from './timeline.js'

function inWindow(expense, application, timeline) {
  return expense && timeline && expense.day >= application.day &&
    (timeline.excludeEnd ? expense.day < timeline.windowEnd : expense.day <= timeline.windowEnd)
}

export function suggestedLinks(ledger, { from, through }) {
  const linked = new Set(eligibleLinks(ledger, through).map(link => link.expenseId))
  const candidates = ledger.expenses.filter(row => row.day >= from && !linked.has(row.id))
  return ledger.applications.flatMap(application => {
    const timeline = applicationTimeline(application, ledger.payments, through)
    return candidates.filter(expense => inWindow(expense, application, timeline))
      .map(expense => ({ expense, application }))
  })
}

export function eligibleLinks(ledger, through) {
  const expenses = new Map(ledger.expenses.map(row => [row.id, row]))
  const applications = new Map(ledger.applications.map(row => [row.id, row]))
  const timelines = new Map(ledger.applications.map(row => [row.id, applicationTimeline(row, ledger.payments, through)]))
  return ledger.links.filter(({ expenseId, applicationId }) => {
    const expense = expenses.get(expenseId)
    const application = applications.get(applicationId)
    const timeline = timelines.get(applicationId)
    return inWindow(expense, application, timeline)
  })
}

export function financialBreakdown(ledger, { from = '', through = '9999-12-31' } = {}) {
  const { careMinutes } = sumLedger(ledger, from, through)
  const links = eligibleLinks(ledger, through)
  const eligible = new Set(links.map(link => link.expenseId))
  const expenses = new Map(ledger.expenses.filter(row => eligible.has(row.id)).map(row => [row.id, row]))
  const payments = new Map(ledger.payments.filter(row => row.day <= through).map(row => [row.id, row]))
  const remainingExpenses = new Map([...expenses].map(([id, row]) => [id, row.amountCents]))
  const remainingPayments = new Map([...payments].map(([id, row]) => [id, row.amountCents]))
  const matched = new Map()
  // Corrections to receipts or expenses can reduce previous allocations.
  for (const match of ledger.matches) {
    const payment = payments.get(match.paymentId)
    const linked = payment && links.some(link => link.expenseId === match.expenseId && link.applicationId === payment.applicationId)
    const amount = linked ? Math.min(match.amountCents, remainingExpenses.get(match.expenseId), remainingPayments.get(match.paymentId)) : 0
    matched.set(match.id, amount)
    if (!amount) continue
    remainingExpenses.set(match.expenseId, remainingExpenses.get(match.expenseId) - amount)
    remainingPayments.set(match.paymentId, remainingPayments.get(match.paymentId) - amount)
  }
  const inPeriod = [...expenses.values()].filter(row => row.day >= from)
  const frontedCents = inPeriod.reduce((sum, row) => sum + row.amountCents, 0)
  const netCents = inPeriod.reduce((sum, row) => sum + remainingExpenses.get(row.id), 0)
  const unmatchedCents = [...payments.values()].filter(row => row.day >= from)
    .reduce((sum, row) => sum + remainingPayments.get(row.id), 0)
  const summary = { frontedCents, matchedCents: frontedCents - netCents, netCents, careMinutes, unmatchedCents, matched }
  return { summary, inPeriod, payments }
}

export function financialSummary(ledger, period) {
  return financialBreakdown(ledger, period).summary
}
