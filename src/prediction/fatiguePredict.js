import weather from './weatherModel.json' with { type: 'json' }
import parameters from './fatigueModel.json' with { type: 'json' }
import { shiftDay } from '../calendar.js'

export const VERSION = 'synthetic-six-ridge-1'
export const ranges = {
  fatigue: [1, 10], stress: [1, 5], sleep: [0, 16], pulse: [30, 200],
  steps: [0, 100000], skin: [-4, 4],
}
const keys = Object.keys(ranges)

export function normalizeInputs(raw, allowMissing = false) {
  if (!raw || Object.keys(raw).length !== keys.length) throw new TypeError('Expected six fields')
  return Object.fromEntries(keys.map(key => {
    const value = raw[key]
    if (allowMissing && value === null) return [key, null]
    const [min, max] = ranges[key]
    if (!Number.isFinite(value) || value < min || value > max ||
        (['fatigue', 'stress', 'steps'].includes(key) && !Number.isInteger(value))) {
      throw new RangeError('Invalid field: ' + key)
    }
    return [key, value]
  }))
}

// Mirror Dema/features.py. The two cut points are simulation assumptions.
export function predictFatigue(raw) {
  const x = normalizeInputs(raw)
  x.sleep = Math.max(0, 7 - x.sleep)
  x.steps = Math.max(0, x.steps - 8000) / 1000
  const contributions = keys.map(key => ({
    key, value: raw[key], contribution: (x[key] - parameters.center[key]) * parameters.weight[key],
  }))
  const total = parameters.base + contributions.reduce((sum, item) => sum + item.contribution, 0)
  const score = Math.max(1, Math.min(10, total))
  const tomorrow_fatigue = Math.round(score * 10) / 10
  return {
    version: VERSION, score, tomorrow_fatigue, change_vs_today: Math.round((tomorrow_fatigue - raw.fatigue) * 10) / 10,
    reference: parameters.base, factors: contributions.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)),
  }
}

export function forecastForDay(record, today, snapshot = null) {
  const targetDay = shiftDay(today, 1)
  const inputs = record?.localDay === today && record.revisions.at(-1)?.answers.six
  const missing = keys.filter(key => inputs?.[key] == null)
  if (missing.length) return { targetDay, status: 'incomplete', missing }
  const base = { targetDay, status: 'estimated', ...predictFatigue(inputs) }
  if (!weather.terms.every(({ key }) => Number.isFinite(snapshot?.[key]))) return base

  // Use only an outlook issued for this target. The original weights were fit
  // on current conditions, so retain the current-only result for comparison.
  const next = snapshot.tomorrow
  const projected = next && (next.day === targetDay || snapshot.liveDemo) && weather.terms.every(({ key }) => Number.isFinite(next[key]))
  const weatherFactors = weather.terms.map(({ key, center, scale, weight }) => {
    // Limit extrapolation beyond the synthetic weather range.
    const term = value => Math.max(-3, Math.min(3, (value - center) / scale)) * weight
    const now = term(snapshot[key])
    const contribution = projected ? (now + term(next[key])) / 2 : now
    return { key, value: snapshot[key], contribution, currentContribution: now,
      forecastValue: projected ? next[key] : null }
  })
  const adjustment = weatherFactors.reduce((sum, term) => sum + term.contribution, 0)
  const score = Math.max(1, Math.min(10, base.score + adjustment))
  const tomorrow_fatigue = Math.round(score * 10) / 10
  return {
    ...base, version: VERSION + (projected ? '+outlook-1' : '+weather-1'), score, tomorrow_fatigue, weatherFactors,
    projected: projected ? next : null,
    currentWeatherScore: Math.max(1, Math.min(10, base.score + weatherFactors.reduce((sum, term) => sum + term.currentContribution, 0))),
    baseFatigue: base.tomorrow_fatigue, weatherChange: Math.round((tomorrow_fatigue - base.tomorrow_fatigue) * 10) / 10,
    change_vs_today: Math.round((tomorrow_fatigue - inputs.fatigue) * 10) / 10,
  }
}
