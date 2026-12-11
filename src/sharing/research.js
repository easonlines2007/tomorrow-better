import { validDay } from '../ledger/ledger.js'

export const researchColumns = [
  ['date', 'Data local de Madrid · AAAA-MM-DD'],
  ['symptom_count', 'Nombre de símptomes marcats · 0 si no n’hi ha'],
  ['fatigue_score_0_4', 'Fatiga · 0 gens, 4 molta'],
  ['sleep_score_0_2', 'Qualitat del son · 0 dolenta, 2 bona'],
  ['stress_score_0_2', 'Estrès · 0 baix, 2 alt'],
  ['activity_score_0_2', 'Activitat · 0 baixa, 2 alta'],
]

const score = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : ''

export function researchCsv(records) {
  const rows = records.filter(record => validDay(record.localDay))
    .sort((a, b) => a.localDay.localeCompare(b.localDay))
    .flatMap(record => {
      const last = record.revisions.at(-1)?.answers
      return last ? [[record.localDay, Array.isArray(last.symptoms) ? last.symptoms.length : '',
        score(last.fatigue, 4), score(last.sleep, 2), score(last.stress, 2), score(last.activity, 2)]] : []
    })
  return {
    count: rows.length, csv: [researchColumns.map(([name]) => name), ...rows].map(row => row.join(',')).join('\r\n') + '\r\n',
  }
}
