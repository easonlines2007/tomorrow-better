import { madridCalendarDay, shiftDay } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { SYMPTOMS } from '../diary/answers.js'
import { summarizeWeather, weatherSeries } from '../weather/snapshot.js'

export const HIGH_FATIGUE_MIN = 3
export const MIN_PAIRS = 28
export const PREDICTED_SYMPTOMS = SYMPTOMS.filter(({ value }) => !['fatigue', 'other'].includes(value))
export const WEATHER_FEATURES = ['temperatureC', 'relativeHumidityPct', 'surfacePressureHpa', 'maxSixHourChangeC']
export const DIARY_FEATURES = ['fatigue', 'sleep', 'stress', 'activity', ...PREDICTED_SYMPTOMS.map(({ value }) => value)]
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

export function inputAt(inputDay, day, weatherHours, recentFatigue = null) {
  if (!day) return { reason: 'input-missing' }
  const { evening } = day
  if (!evening) return { reason: 'input-evening-missing' }
  const inputRevision = evening.revision
  const forecastAt = new Date(evening.time).toISOString()
  const { fatigue, sleep, stress, activity, symptoms } = evening.answers
  const snapshot = weatherHours && summarizeWeather(weatherHours, forecastAt)
  const sameDay = snapshot && madridCalendarDay(snapshot.validAt) === inputDay
  const features = { fatigue, sleep, stress, activity, recentFatigue }
  for (const { value } of PREDICTED_SYMPTOMS) {
    features[value] = Array.isArray(symptoms) ? Number(symptoms.includes(value)) : null
  }
  for (const key of WEATHER_FEATURES) {
    features[key] = sameDay && Number.isFinite(snapshot[key]) ? snapshot[key] : null
  }
  const weather = WEATHER_FEATURES.some(key => features[key] !== null)
    ? { status: 'used', validAt: snapshot.validAt, availableAt: snapshot.availableAt }
    : { status: weatherHours ? 'missing' : 'disabled' }
  const reason = isFatigueRating(fatigue) ? undefined : 'input-fatigue-missing'
  features.fatigue = reason ? null : fatigue
  return { inputRevision, forecastAt, features, weather, ...(reason && { reason }) }
}

export function hasDiaryInput(input) {
  return input && DIARY_FEATURES.some(key => Number.isFinite(input[key]))
}

export function predictionInput(inputDay, days, weatherByDay) {
  const time = days.get(inputDay)?.evening?.time
  const previous = [1, 2, 3].map(offset => days.get(shiftDay(inputDay, -offset))?.evening)
    .filter(entry => entry?.time <= time && isFatigueRating(entry.answers.fatigue))
  const recentFatigue = previous.length >= 2
    ? previous.reduce((total, entry) => total + entry.answers.fatigue, 0) / previous.length : null
  // A local day's snapshot can start in the previous UTC day and look back another 30 hours.
  const weatherHours = weatherByDay && [2, 1, 0].flatMap(offset => weatherByDay.get(shiftDay(inputDay, -offset)) ?? [])
  return inputAt(inputDay, days.get(inputDay), weatherHours, recentFatigue)
}

export function resultOnDay(target) {
  if (!target) return { reason: 'target-missing' }
  if (!target.evening) return { reason: 'target-evening-missing' }
  const { fatigue, symptoms } = target.latest.answers
  const rated = isFatigueRating(fatigue)
  return {
    labelRevision: target.latest.revision,
    labelAvailableAt: new Date(target.latest.time).toISOString(),
    symptoms: Array.isArray(symptoms) ? symptoms : null,
    ...(rated ? { fatigueScore: fatigue, highFatigue: fatigue >= HIGH_FATIGUE_MIN } : { reason: 'target-fatigue-missing' }),
  }
}

export function indexPermittedWeather(profile, weatherHours) {
  if (!isConsentGranted(profile, 'weather')) return null
  const [personId, source, cityId] = weatherSeries(profile)
  const byDay = new Map()
  for (const hour of weatherHours) {
    if (hour.personId !== personId || hour.cityId !== cityId || hour.source !== source) continue
    const time = Date.parse(hour.validAt)
    if (!Number.isFinite(time)) continue
    const utcDay = new Date(time).toISOString().slice(0, 10)
    if (!byDay.has(utcDay)) byDay.set(utcDay, [])
    byDay.get(utcDay).push(hour)
  }
  return byDay
}

export function calculatePersonalBaseline({ profile, cutoff, diaryDays, weatherHours = [] }) {
  const inputDay = madridCalendarDay(cutoff)
  const cutoffAt = new Date(cutoff).toISOString()
  if (!isConsentGranted(profile, 'diary')) {
    return {
      inputDay, targetDay: shiftDay(inputDay, 1), cutoffAt, current: null, pairs: [], symptomPairs: [], decisions: [],
      validPairCount: 0, highFatigueCount: 0, highFatigueRate: null, reasons: ['diary-disabled'],
    }
  }

  const days = diaryAsOf(diaryDays, profile.personId, Date.parse(cutoffAt))
  const permittedWeather = indexPermittedWeather(profile, weatherHours)
  const pairs = []
  const symptomPairs = []
  const decisions = []
  for (const day of [...days.keys()].sort()) {
    if (day >= inputDay) break
    const targetDay = shiftDay(day, 1)
    const dates = { inputDay: day, targetDay }
    const input = predictionInput(day, days, permittedWeather)
    const label = resultOnDay(days.get(targetDay))
    const reason = input.reason ?? label.reason
    decisions.push({ ...dates, reason: reason ?? 'paired' })
    if (!reason) pairs.push({ ...dates, ...input, ...label })
    if (hasDiaryInput(input.features) && Array.isArray(label.symptoms)) {
      symptomPairs.push({ ...dates, features: input.features, symptoms: label.symptoms })
    }
  }

  const current = predictionInput(inputDay, days, permittedWeather)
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
    inputDay, targetDay: shiftDay(inputDay, 1), cutoffAt, current, pairs, symptomPairs, decisions,
    validPairCount, highFatigueCount, highFatigueRate: validPairCount ? highFatigueCount / validPairCount : null,
    reasons,
  }
}
