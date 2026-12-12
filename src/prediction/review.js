import { shiftDay } from '../calendar.js'

export const environmentKeys = ['temperatureC', 'relativeHumidityPct', 'surfacePressureHpa', 'maxSixHourChangeC', 'daylightHours']

// This small snapshot belongs to the revision that produced it. Never recalculate
// a past score from today's weather or a later version of the model.
export function snapshotOf(estimate, weather, issuedAt) {
  if (estimate.status !== 'estimated') return null
  const environment = weather && Object.fromEntries(environmentKeys.map(key => [key, weather[key] ?? null]))
  return {
    issuedAt, targetDay: estimate.targetDay, version: estimate.version,
    predicted: estimate.tomorrow_fatigue, base: estimate.baseFatigue ?? estimate.personal.before,
    environment, tomorrow: estimate.projected ?? null, weatherSource: weather?.source ?? null,
    personalAdjustment: estimate.personal.bias, daylightAdjustment: estimate.personal.daylightChange,
  }
}

export function pairedEntries(records) {
  const latest = new Map(records.map(row => [row.localDay, row.revisions.at(-1)]))
  return [...latest].flatMap(([day, revision]) => {
    if (!revision?.answers.six) return []
    const targetDay = shiftDay(day, 1)
    const actual = latest.get(targetDay)?.answers.six?.fatigue ?? null
    const saved = revision.forecast
    const forecast = saved?.targetDay === targetDay ? saved : null
    const error = forecast && Number.isFinite(actual)
      ? Math.round((forecast.predicted - actual) * 10) / 10 : null
    return [{ day, targetDay, six: revision.answers.six, forecast, actual, error }]
  })
}

export function accuracy(rows) {
  const matched = rows.filter(row => Number.isFinite(row.error))
  if (!matched.length) return null
  const mean = metric => matched.reduce((sum, row) => sum + metric(row), 0) / matched.length
  return { count: matched.length, mae: mean(row => Math.abs(row.error)),
    baselineMae: mean(row => Math.abs(row.six.fatigue - row.actual)) }
}

// Split each continuous input at the person's median, keeping ties together.
// Show sample sizes so a single unusual day cannot be mistaken for a pattern.
export function associations(rows, allowWeather) {
  const keys = ['sleep', 'stress', 'steps', 'pulse', 'skin', ...(allowWeather ? environmentKeys : [])]
  return keys.flatMap(key => {
    const samples = rows.map(row => ({
      value: row.six[key] ?? row.forecast?.environment?.[key], actual: row.actual,
    })).filter(r => Number.isFinite(r.value) && Number.isFinite(r.actual)).sort((a, b) => a.value - b.value)
    if (samples.length < 10) return []
    const mid = Math.floor(samples.length / 2)
    const threshold = samples[mid - 1].value
    const lower = samples.filter(r => r.value <= threshold)
    const higher = samples.filter(r => r.value > threshold)
    if (Math.min(lower.length, higher.length) < 5) return []
    const mean = group => group.reduce((sum, r) => sum + r.actual, 0) / group.length
    const difference = mean(higher) - mean(lower)
    return Math.abs(difference) < 0.05 ? [] : [{ key, threshold, difference, lower: lower.length, higher: higher.length }]
  }).sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference)).slice(0, 3)
}
