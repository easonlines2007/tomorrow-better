import { madridCalendarDay, shiftDay } from '../calendar.js'

export const DEMO_TIME = '2026-12-01T18:00:00.000Z'
export const HISTORY_LENGTH = 90
export const DEMO_DAY = madridCalendarDay(DEMO_TIME)
const firstDay = shiftDay(DEMO_DAY, -HISTORY_LENGTH)

// Prototype assumptions. Both people share one synthetic city's weather.
export const SCENARIOS = [
  { id: 'laia', name: 'Laia', seed: 413, baseline: 1.65, temperatureWeight: .20, stressWeight: .20 },
  { id: 'marc', name: 'Marc', seed: 997, baseline: 1.95, temperatureWeight: .025, stressWeight: 1.05 },
  { id: 'nou', name: 'Perfil nou', seed: 19 },
]

export function getScenario(id) {
  const scenario = SCENARIOS.find(item => item.id === id)
  if (!scenario) throw new RangeError('Unknown demonstration scenario.')
  return scenario
}

function randomFrom(seed) {
  let state = seed >>> 0
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const roundTenth = value => Math.round(value * 10) / 10

export function generateDemoWeather() {
  const random = randomFrom(2718)
  const hours = []
  const start = Date.parse(shiftDay(firstDay, -1) + 'T00:00:00Z')
  const end = Date.parse(DEMO_TIME)
  for (let at = start; at <= end; at += 3_600_000) {
    const elapsedDays = (at - start) / 86_400_000
    const cycle = Math.cos(2 * Math.PI * (elapsedDays - 15 / 24))
    const temperatureC = 18 + 6 * Math.sin(2 * Math.PI * elapsedDays / 13) + 3.5 * cycle + random() - .5
    const validAt = new Date(at).toISOString()
    hours.push({
      validAt, availableAt: validAt, temperatureC: roundTenth(temperatureC),
      relativeHumidityPct: Math.round(clamp(67 - 12 * cycle + (random() - .5) * 10, 0, 100)),
      surfacePressureHpa: roundTenth(1003 + 7 * Math.cos(elapsedDays / 4) + random()),
    })
  }
  return hours
}

export function generateDemoDiary(scenarioId) {
  const scenario = getScenario(scenarioId)
  if (scenario.id === 'nou') return []
  const random = randomFrom(scenario.seed)
  const eveningTemperatures = new Map(generateDemoWeather()
    .filter(hour => hour.validAt.includes('T17:00:00'))
    .map(hour => [madridCalendarDay(hour.validAt), hour.temperatureC]))
  const days = []
  let previousStress = 1
  for (let i = 0; i < HISTORY_LENGTH; i++) {
    const localDay = shiftDay(firstDay, i)
    const earlierTemp = eveningTemperatures.get(shiftDay(localDay, -1))
    const fatigue = clamp(Math.round(scenario.baseline + (earlierTemp - 20) * scenario.temperatureWeight
      + (previousStress - 1) * scenario.stressWeight + (random() - .5) * 2.4), 0, 4)
    const stress = Math.floor(random() * 3)
    const sleep = clamp(Math.round(1.2 - .3 * (previousStress - 1) + (random() - .5) * 2.4), 0, 2)
    const activity = Math.floor(random() * 3)
    const symptoms = fatigue >= 3 ? ['fatigue'] : random() < .29 ? ['tingling'] : []
    previousStress = stress
    // Skip whole entries as well as individual answers, independently of UI permissions.
    if (random() < .065) continue
    const answers = { symptoms, fatigue, sleep, stress, activity }
    for (const field of Object.keys(answers)) if (random() < .07) answers[field] = null
    const savedAt = localDay + 'T18:15:00.000Z'
    days.push({ localDay, revisions: [{ revision: 1, savedAt, availableAt: savedAt, answers }] })
  }
  return days
}
