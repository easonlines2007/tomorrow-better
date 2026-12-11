import { withLocalData } from '../profiles/localData.js'
import { emptyLedger, expenseCategories, positiveInteger, requireDay } from './ledger.js'
import { applicationKinds, outcomes } from './timeline.js'
import { eligibleLinks, financialSummary } from './reimbursements.js'

export const readLedger = async personId => ({ ...emptyLedger, ...await withLocalData(personId, 'ledger', 'ledger') })

export function changeLedger(personId, change) {
  return withLocalData(personId, 'ledger', 'ledger', data => change({ ...emptyLedger, ...data }))
}

export function saveApplication(personId, { id, kind, day, outcome, decisionDay, serviceDay }) {
  requireDay(day)
  if (!Object.hasOwn(applicationKinds, kind) || !Object.hasOwn(outcomes, outcome)) throw new TypeError('Invalid application.')
  decisionDay = outcome !== 'pending' ? requireDay(decisionDay) : null
  serviceDay = kind === 'service' && outcome === 'approved' && serviceDay ? requireDay(serviceDay) : null
  if ((decisionDay && decisionDay < day) || (serviceDay && serviceDay < decisionDay)) {
    throw new RangeError('Comprova l’ordre de les dates.')
  }
  return changeLedger(personId, ledger => {
    const receipts = ledger.payments.filter(row => row.applicationId === id)
    if (receipts.length && (kind !== 'cash' || outcome !== 'approved' || receipts.some(row => row.day < decisionDay))) {
      throw new RangeError('Corregeix primer els cobraments d’aquesta sol·licitud.')
    }
    return { ...ledger, applications: putRow(ledger.applications, { id, kind, day, outcome, decisionDay, serviceDay }) }
  })
}

export function savePayment(personId, { id, applicationId, day, amountCents }) {
  requireDay(day)
  positiveInteger(amountCents)
  return changeLedger(personId, ledger => {
    const application = ledger.applications.find(row => row.id === applicationId)
    if (id && ledger.payments.find(row => row.id === id)?.applicationId !== applicationId) {
      throw new RangeError('El cobrament no correspon a aquesta sol·licitud.')
    }
    if (application?.kind !== 'cash' || application.outcome !== 'approved' || day < application.decisionDay) {
      throw new RangeError('El cobrament ha de correspondre a un ajut econòmic aprovat.')
    }
    return { ...ledger, payments: putRow(ledger.payments, { id, applicationId, day, amountCents }) }
  })
}

export function deletePayment(personId, id) {
  return changeLedger(personId, ledger => ({ ...ledger,
    payments: ledger.payments.filter(row => row.id !== id), matches: ledger.matches.filter(row => row.paymentId !== id),
  }))
}

export function newLedgerId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), word => word.toString(16).padStart(8, '0')).join('')
}

export function putRow(rows, row) {
  if (row.id && !rows.some(item => item.id === row.id)) throw new DOMException('El registre ja no existeix.', 'NotFoundError')
  return row.id ? rows.map(item => item.id === row.id ? row : item) : [...rows, { ...row, id: newLedgerId() }]
}

export function saveLedgerEntry(personId, type, { id, day, category, amountCents, careMinutes }) {
  requireDay(day)
  let row
  if (type === 'expenses' && Object.hasOwn(expenseCategories, category)) {
    row = { id, day, category, amountCents: positiveInteger(amountCents) }
  } else if (type === 'care') {
    row = { id, day, careMinutes: positiveInteger(careMinutes) }
  } else throw new TypeError('Tipus de registre no vàlid.')
  return changeLedger(personId, ledger => ({ ...ledger, [type]: putRow(ledger[type], row) }))
}

export function deleteLedgerEntry(personId, type, id) {
  if (type !== 'expenses' && type !== 'care') throw new TypeError('Tipus de registre no vàlid.')
  return changeLedger(personId, ledger => ({
    ...ledger, [type]: ledger[type].filter(row => row.id !== id),
    links: type === 'expenses' ? ledger.links.filter(row => row.expenseId !== id) : ledger.links,
    matches: type === 'expenses' ? ledger.matches.filter(row => row.expenseId !== id) : ledger.matches,
  }))
}

export function linkExpense(personId, expenseId, applicationId, enabled = true) {
  return changeLedger(personId, ledger => {
    if (!ledger.expenses.some(row => row.id === expenseId) || !ledger.applications.some(row => row.id === applicationId)) {
      throw new RangeError('Tria una despesa i una sol·licitud vàlides.')
    }
    const links = ledger.links.filter(row => row.expenseId !== expenseId || row.applicationId !== applicationId)
    if (enabled) links.push({ expenseId, applicationId })
    const paymentIds = new Set(ledger.payments.filter(row => row.applicationId === applicationId).map(row => row.id))
    const matches = enabled ? ledger.matches : ledger.matches.filter(row => row.expenseId !== expenseId || !paymentIds.has(row.paymentId))
    return { ...ledger, links, matches }
  })
}

export function saveMatch(personId, { id, paymentId, expenseId, amountCents }) {
  positiveInteger(amountCents)
  return changeLedger(personId, ledger => {
    const payment = ledger.payments.find(row => row.id === paymentId)
    const eligible = eligibleLinks(ledger, '9999-12-31').some(row =>
      row.expenseId === expenseId && row.applicationId === payment?.applicationId)
    if (!eligible) throw new RangeError('Vincula una despesa del període d’avançament amb aquest ajut.')
    const row = { id: id ?? newLedgerId(), paymentId, expenseId, amountCents }
    const matches = id ? putRow(ledger.matches, row) : [...ledger.matches, row]
    const summary = financialSummary({ ...ledger, matches })
    const existing = financialSummary(ledger).matched
    if (summary.matched.get(row.id) !== amountCents || matches.some(item =>
      item.id !== row.id && summary.matched.get(item.id) < existing.get(item.id))) {
      throw new RangeError('L’import supera el saldo disponible del cobrament o de la despesa.')
    }
    return { ...ledger, matches }
  })
}

export function deleteMatch(personId, id) {
  return changeLedger(personId, ledger => ({ ...ledger, matches: ledger.matches.filter(row => row.id !== id) }))
}
