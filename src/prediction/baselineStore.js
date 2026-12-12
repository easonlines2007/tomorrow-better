import { readProtected } from '../storageCrypto.js'
import { madridCalendarDay, profileInstant } from '../calendar.js'
import { withActiveDiary } from '../diary/diaryStore.js'
import { readWeatherSeries } from '../weather/weatherStore.js'
import { calculatePersonalBaseline } from './baseline.js'

export function readPersonalBaseline(personId, cutoff) {
  return withActiveDiary(personId, 'readonly', (diary, profile, tx) =>
    readBaselineInTransaction(tx, profile, cutoff), ['weatherHours'])
}

export async function readBaselineInTransaction(tx, profile, cutoff = profileInstant(profile)) {
  const day = madridCalendarDay(cutoff)
  const cutoffAt = new Date(cutoff).toISOString()
  const personId = profile.personId
  const [diaryDays, weatherHours] = await Promise.all([
    readProtected(tx.objectStore('diaryDays').getAll(IDBKeyRange.bound([personId], [personId, day]))),
    readWeatherSeries(tx, profile, cutoffAt),
  ])
  return calculatePersonalBaseline({ profile, cutoff: cutoffAt, diaryDays, weatherHours })
}
