import { t, localized } from '../language.js'
export const expenseCategories = { therapy: 'Tractament', transport: 'Transport', equipment: 'Adaptacions', paidCare: 'Cures remunerades', other: 'Altres' }
export const emptyLedger = { expenses: [], care: [], applications: [], payments: [], links: [], matches: [] }

const euros = localized(Intl.NumberFormat, { style: 'currency', currency: 'EUR' })
const hours = localized(Intl.NumberFormat, { maximumFractionDigits: 2 })
export const formatMoney = cents => euros.format(cents / 100)
export const formatCare = minutes => hours.format(minutes / 60) + ' h'

export function eurosToCents(value) {
  const [whole, fraction = ''] = String(value).trim().replace(',', '.').split('.')
  if (!/^\d{1,8}([.,]\d{1,2})?$/.test(String(value).trim())) throw new RangeError(t('Import no vàlid.'))
  return positiveInteger(Number(whole) * 100 + Number(fraction.padEnd(2, '0')))
}

export function positiveInteger(value) {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError(t('Introdueix un valor positiu vàlid.'))
  return value
}

export function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const date = new Date(day + 'T00:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
}

export function requireDay(day) {
  if (!validDay(day)) throw new RangeError(t('Data no vàlida.'))
  return day
}

export function sumLedger(ledger, from = '', through = '9999-12-31') {
  const inRange = row => row.day >= from && row.day <= through
  return {
    amountCents: ledger.expenses.filter(inRange).reduce((sum, row) => sum + row.amountCents, 0),
    careMinutes: ledger.care.filter(inRange).reduce((sum, row) => sum + row.careMinutes, 0),
  }
}
