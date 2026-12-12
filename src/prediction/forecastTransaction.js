import { readProtected } from '../storageCrypto.js'
import { profileInstant, shiftDay } from '../calendar.js'
import { snapshotOf } from './review.js'
import { isFreshWeather } from '../weather/openMeteo.js'
import { selectedCity, summarizeWeather, WEATHER_LOOKBACK_MS } from '../weather/snapshot.js'
import { readWeatherSeries } from '../weather/weatherStore.js'
import { HISTORY_DAYS, personalForecast } from './personal.js'

export async function forecastInTransaction(tx, profile, today, pendingDay = null) {
  const cutoff = selectedCity(profile) === 'demo' ? profileInstant(profile) : new Date().toISOString()
  const first = shiftDay(today, -HISTORY_DAYS)
  // Two extra calendar days cover the 30-hour temperature lookup across Madrid midnight.
  const start = shiftDay(first, -2) + 'T00:00:00.000Z'
  const [records, hours] = await Promise.all([
    readProtected(tx.objectStore('diaryDays').getAll(
      IDBKeyRange.bound([profile.personId, first], [profile.personId, today]),
    )),
    readWeatherSeries(tx, profile, cutoff, start),
  ])
  if (pendingDay) {
    if (records.at(-1)?.localDay === today) records.pop()
    records.push(pendingDay)
  }
  const since = Date.parse(cutoff) - WEATHER_LOOKBACK_MS - 2 * 3600000
  const snapshot = summarizeWeather(hours.filter(hour => Date.parse(hour.validAt) >= since), cutoff)
  const fresh = isFreshWeather(snapshot, Date.parse(cutoff)) ? snapshot : null
  // The demo clock is fixed. Keep the actual forecast date visible and never
  // substitute live projections for historical weather in calibration.
  if (fresh && profile.demo && fresh.source === 'open-meteo') fresh.liveDemo = true
  const estimate = personalForecast(profile.personId, today, records, fresh, hours)
  if (pendingDay) {
    const revision = pendingDay.revisions.at(-1)
    revision.forecast = snapshotOf(estimate, fresh, revision.savedAt)
  }
  const answers = records.map(row => row.revisions.at(-1)?.answers)
  const flags = records.at(-1)?.localDay === today ? answers.at(-1)?.changes : undefined
  const heatSensitive = answers.some(answer => answer?.changes?.includes('heat'))
  const saved = records.at(-1)?.localDay === today ? records.at(-1).revisions.at(-1).forecast : null
  return { ...estimate, savedScore: saved?.predicted ?? null, flags, outlook: heatSensitive ? fresh?.outlook ?? null : null }
}
