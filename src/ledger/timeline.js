import { validDay } from './ledger.js'

export const applicationKinds = { cash: 'Ajut econòmic', service: 'Servei', recognition: 'Reconeixement' }
export const outcomes = { pending: 'En tramitació', approved: 'Aprovada', rejected: 'Denegada' }

export function dayDifference(first, last) {
  return Math.round((Date.parse(last) - Date.parse(first)) / 86_400_000)
}

export function applicationTimeline(application, payments, through) {
  const { id, kind, day, decisionDay, outcome, serviceDay } = application
  if (!validDay(through) || through < day) return null
  const decision = decisionDay && decisionDay <= through ? decisionDay : null
  let status = decision ? outcomes[outcome] : outcomes.pending
  const receipts = payments.filter(row => row.applicationId === id && row.day <= through)
    .sort((a, b) => a.day.localeCompare(b.day))
  const firstPaymentDay = decision && outcome === 'approved' && kind === 'cash' ? receipts[0]?.day : null
  const enabledServiceDay = decision && outcome === 'approved' && kind === 'service' && serviceDay <= through ? serviceDay : null
  let arrivalDays = null
  if (decision && outcome === 'approved') {
    if (kind === 'cash') status = firstPaymentDay ? 'Cobrada' : 'Aprovada, pendent de cobrament'
    if (kind === 'service') status = enabledServiceDay ? 'Servei actiu' : 'Aprovada, pendent d’activació'
    if (kind !== 'recognition') arrivalDays = dayDifference(day, firstPaymentDay ?? enabledServiceDay ?? through)
  }
  return {
    status, decisionDays: dayDifference(day, decision ?? through), arrivalDays,
    firstPaymentDay, decision, approved: !!decision && outcome === 'approved',
    windowEnd: firstPaymentDay ?? enabledServiceDay ?? (decision && (outcome === 'rejected' || kind === 'recognition') ? decision : through),
    excludeEnd: !!(firstPaymentDay || enabledServiceDay),
  }
}
