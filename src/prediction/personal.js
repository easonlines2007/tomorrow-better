import { madridCalendarDay, shiftDay } from '../calendar.js'
import { isFreshWeather } from '../weather/openMeteo.js'
import { summarizeWeather } from '../weather/snapshot.js'
import { forecastForDay } from './fatiguePredict.js'

export const HISTORY_DAYS = 90
export const MIN_CALIBRATION_PAIRS = 7
export const MIN_DAYLIGHT_PAIRS = 28
const clamp = (x, bound) => Math.max(-bound, Math.min(bound, x))
const tenth = n => Math.round(n * 10) / 10

// Replay each input using only the weather available when that revision was saved.
// A missing day breaks a pair. Never convert historical 0–4 scores to 1–10 labels.
export function personalForecast(personId, today, records, snapshot, hours = []) {
  const first = shiftDay(today, -HISTORY_DAYS)
  const days = new Map(records.filter(row => row.personId === personId && row.localDay <= today
    && row.localDay >= first).map(row => [row.localDay, row]))
  const current = days.get(today)
  const base = forecastForDay(current, today, snapshot)
  if (base.status !== 'estimated') return base
  const byDay = new Map()
  if (base.weatherFactors) {
    for (const hour of hours) {
      if (hour.personId !== personId || hour.cityId !== snapshot.cityId || hour.source !== snapshot.source) continue
      const day = madridCalendarDay(hour.validAt)
      if (!byDay.has(day)) byDay.set(day, [])
      byDay.get(day).push(hour)
    }
  }
  const light = (estimate, weather) => estimate.weatherFactors
    ? estimate.projected?.daylightHours ?? weather.daylightHours : null
  const pairs = []
  for (const [day, record] of days) {
    const actual = days.get(shiftDay(day, 1))?.revisions.at(-1)?.answers.six?.fatigue
    if (!Number.isFinite(actual)) continue
    const input = record.revisions.at(-1)
    if (!input?.answers.six) continue
    const at = input.availableAt ?? input.savedAt
    const past = summarizeWeather([0, -1, -2].flatMap(d => byDay.get(shiftDay(day, d)) ?? []), at)
    const weather = isFreshWeather(past, Date.parse(at)) ? past : null
    const estimate = forecastForDay(record, day, weather)
    if (estimate.status !== 'estimated') continue
    pairs.push({ residual: actual - estimate.score, daylight: light(estimate, weather) })
  }
  // Prototype regularisation: seven zero-error prior pairs, then at most one point of bias.
  const count = pairs.length
  const bias = count >= MIN_CALIBRATION_PAIRS
    ? clamp(pairs.reduce((sum, p) => sum + p.residual, 0) / (count + MIN_CALIBRATION_PAIRS), 1) : 0
  const daylight = light(base, snapshot)
  const lit = pairs.filter(p => Number.isFinite(p.daylight))
  let daylightChange = null
  if (Number.isFinite(daylight) && lit.length >= MIN_DAYLIGHT_PAIRS) {
    const center = lit.reduce((sum, p) => sum + p.daylight, 0) / lit.length
    const variance = lit.reduce((sum, p) => sum + (p.daylight - center) ** 2, 0)
    // Do not infer a slope from nearly constant daylight or impose a shared direction.
    if (variance / lit.length >= 0.25 ** 2) {
      const covariance = lit.reduce((sum, p) => sum + (p.daylight - center) * p.residual, 0)
      daylightChange = clamp((daylight - center) * covariance / (variance + lit.length), 0.5)
    }
  }
  const score = Math.max(1, Math.min(10, base.score + bias + (daylightChange ?? 0)))
  const tomorrow_fatigue = tenth(score)
  return {
    ...base, score, tomorrow_fatigue, version: base.version + '+personal-1',
    change_vs_today: tenth(tomorrow_fatigue - current.revisions.at(-1).answers.six.fatigue),
    personal: { count, bias, daylight, daylightCount: lit.length, daylightChange, before: base.tomorrow_fatigue },
  }
}
