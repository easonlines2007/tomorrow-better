import { madridCalendarDay, shiftDay } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { summarizeWeather, weatherSeries } from '../weather/snapshot.js'

export const HIGH_FATIGUE_MIN = 3
export const MIN_PAIRS = 28
const eveningStartHour = 18
const madridHour = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Madrid', hour: 'numeric', hourCycle: 'h23',
})

function isFatigueRating(value) {
  return Number.isInteger(value) && value >= 0 && value <= 4
}

export function diaryAsOf(diaryDays, personId, cutoffMs) {
  const days = new Map()
  for (const day of diaryDays) {
    if (day.personId !== personId) continue
    let latest = null
    let evening = null
    for (const revision of day.revisions) {
      // Older ordinary entries recorded their availability as savedAt.
      const time = Date.parse(revision.availableAt ?? revision.savedAt)
      if (!Number.isFinite(time) || time > cutoffMs) continue
      const visible = { revision: revision.revision, time, answers: revision.answers }
      if (!latest || latest.revision < visible.revision) latest = visible
      if ((!evening || evening.revision < visible.revision) &&
          madridCalendarDay(time) === day.localDay && Number(madridHour.format(time)) >= eveningStartHour) {
        evening = visible
      }
    }
    if (latest) days.set(day.localDay, { latest, evening })
  }
  return days
}

export function inputAt(inputDay, day, weatherHours) {
  if (!day) return { reason: 'input-missing' }
  const { evening } = day
  if (!evening) return { reason: 'input-evening-missing' }
  const inputRevision = evening.revision
  const forecastAt = new Date(evening.time).toISOString()
  const { fatigue, sleep, stress } = evening.answers
  if (!isFatigueRating(fatigue)) return { reason: 'input-fatigue-missing', inputRevision, forecastAt }

  const snapshot = weatherHours && summarizeWeather(weatherHours, forecastAt)
  const sameDay = snapshot && madridCalendarDay(snapshot.validAt) === inputDay
  const temperatureC = sameDay && Number.isFinite(snapshot.temperatureC) ? snapshot.temperatureC : null
  const weather = temperatureC !== null
    ? { status: 'used', validAt: snapshot.validAt, availableAt: snapshot.availableAt }
    : { status: weatherHours ? 'missing' : 'disabled' }
  return { inputRevision, forecastAt, features: { fatigue, sleep, stress, temperatureC }, weather }
}

export function resultOnDay(target) {
  if (!target) return { reason: 'target-missing' }
  if (!target.evening) return { reason: 'target-evening-missing' }
  if (!isFatigueRating(target.latest.answers.fatigue)) return { reason: 'target-fatigue-missing' }
  return {
    labelRevision: target.latest.revision,
    labelAvailableAt: new Date(target.latest.time).toISOString(),
    highFatigue: target.latest.answers.fatigue >= HIGH_FATIGUE_MIN,
  }
}

export function permittedWeatherHours(profile, weatherHours) {
  if (!isConsentGranted(profile, 'weather')) return null
  const [personId, source, cityId] = weatherSeries(profile)
  return weatherHours.filter(hour => hour.personId === personId && hour.cityId === cityId && hour.source === source)
}

export function calculatePersonalBaseline({ profile, cutoff, diaryDays, weatherHours = [] }) {
  const inputDay = madridCalendarDay(cutoff)
  const cutoffAt = new Date(cutoff).toISOString()
  if (!isConsentGranted(profile, 'diary')) {
    return {
      inputDay, targetDay: shiftDay(inputDay, 1), cutoffAt, current: null, pairs: [], decisions: [],
      validPairCount: 0, highFatigueCount: 0, highFatigueRate: null, reasons: ['diary-disabled'],
    }
  }

  const days = diaryAsOf(diaryDays, profile.personId, Date.parse(cutoffAt))
  const permittedWeather = permittedWeatherHours(profile, weatherHours)
  const pairs = []
  const decisions = []
  for (const day of [...days.keys()].sort()) {
    if (day >= inputDay) break
    const targetDay = shiftDay(day, 1)
    const dates = { inputDay: day, targetDay }
    const input = inputAt(day, days.get(day), permittedWeather)
    if (input.reason) {
      decisions.push({ ...dates, reason: input.reason })
      continue
    }
    const label = resultOnDay(days.get(targetDay))
    decisions.push({ ...dates, reason: label.reason ?? 'paired' })
    if (!label.reason) pairs.push({ ...dates, ...input, ...label })
  }

  const current = inputAt(inputDay, days.get(inputDay), permittedWeather)
  const validPairCount = pairs.length
  const highFatigueCount = pairs.filter(pair => pair.highFatigue).length
  const reasons = []
  if (!validPairCount) reasons.push('no-valid-pairs')
  else {
    if (validPairCount < MIN_PAIRS) reasons.push('below-minimum-pairs')
    if (highFatigueCount === 0 || highFatigueCount === validPairCount) reasons.push('single-label')
  }
  if (current.reason) reasons.push(current.reason)
  return {
    inputDay, targetDay: shiftDay(inputDay, 1), cutoffAt, current, pairs, decisions,
    validPairCount, highFatigueCount, highFatigueRate: validPairCount ? highFatigueCount / validPairCount : null,
    reasons,
  }
}
