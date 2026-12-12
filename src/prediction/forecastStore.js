import { withActiveDiary } from '../diary/diaryStore.js'
import { forecastInTransaction } from './forecastTransaction.js'

export function readForecast(personId, today) {
  return withActiveDiary(personId, 'readonly', (_, profile, tx) =>
    forecastInTransaction(tx, profile, today), ['weatherHours'])
}
