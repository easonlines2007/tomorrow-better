import { madridCalendarDay, shiftDay } from '../calendar.js'

export const DEMO_TIME = '2026-12-01T18:00:00.000Z'
export const HISTORY_LENGTH = 90
export const DEMO_DAY = madridCalendarDay(DEMO_TIME)
const firstDay = shiftDay(DEMO_DAY, -HISTORY_LENGTH)

// Prototype assumptions. Both people share one synthetic city's weather.
export const SCENARIOS = [
  { id: 'laia', name: 'Laia', seed: 413, baseline: 1.65, temperatureWeight: .20, stressWeight: .20 },
  { id: 'marc', name: 'Marc', seed: 997, baseline: 1.95, temperatureWeight: .025, stressWeight: 1.05 },
  { id: 'nora', name: 'Nora', seed: 812 },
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

export function generateDemoWeather(through = DEMO_TIME) {
  const random = randomFrom(2718)
  const hours = []
  const start = Date.parse(shiftDay(firstDay, -1) + 'T00:00:00Z')
  const end = Date.parse(through)
  for (let at = start; at <= end; at += 3_600_000) {
    const elapsedDays = (at - start) / 86_400_000
    const cycle = Math.cos(2 * Math.PI * (elapsedDays - 15 / 24))
    const temperatureC = 18 + 6 * Math.sin(2 * Math.PI * elapsedDays / 13) + 3.5 * cycle + random() - .5
    const validAt = new Date(at).toISOString()
    hours.push({
      // Synthetic autumn daylight for the fixed Barcelona scenario.
      // Generated from the known seasonal cycle only, without future diary data.
      tomorrow: { day: shiftDay(madridCalendarDay(at), 1),
        temperatureC: roundTenth(21 + 5 * Math.sin(2 * Math.PI * (Math.floor(elapsedDays) + 1.7) / 13)),
        relativeHumidityPct: 60, surfacePressureHpa: roundTenth(1003 + 7 * Math.cos((elapsedDays + 1) / 4)),
        maxSixHourChangeC: 5.5, daylightHours: roundTenth(13 - 3.6 * (Math.floor(elapsedDays) + 1) / HISTORY_LENGTH) },
      outlook: { day: shiftDay(madridCalendarDay(at), 1), highC: 25 },
      daylightHours: roundTenth(13 - 3.6 * Math.min(1, Math.floor(elapsedDays) / HISTORY_LENGTH)),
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
  if (scenario.id === 'nora') {
    // Separate fixture for the current scale. Leave the legacy scenarios intact.
    const random = randomFrom(scenario.seed)
    return Array.from({ length: 42 }, (_, i) => {
      const localDay = shiftDay(DEMO_DAY, i - 42)
      const savedAt = localDay + 'T18:15:00.000Z'
      const six = { fatigue: Math.round(4 + i / 14 + random()), stress: 2 + i % 2,
        sleep: 7 + i % 2, pulse: 69, steps: 6700 + i * 30, skin: 0 }
      const answers = { six, symptoms: [], fatigue: Math.round((six.fatigue - 1) * 4 / 9),
        stress: Math.round((six.stress - 1) / 2), sleep: null, activity: null }
      return { localDay, revisions: [{ revision: 1, savedAt, availableAt: savedAt, answers }] }
    })
  }
  const random = randomFrom(scenario.seed)
  const symptomRandom = randomFrom(scenario.seed + 728)
  const eveningTemperatures = new Map(generateDemoWeather()
    .filter(hour => hour.validAt.includes('T17:00:00'))
    .map(hour => [madridCalendarDay(hour.validAt), hour.temperatureC]))
  const days = []
  let previousStress = 1
  let previousActivity = 1
  let pain = false
  let stiffness = false
  for (let i = 0; i < HISTORY_LENGTH; i++) {
    const localDay = shiftDay(firstDay, i)
    const earlierTemp = eveningTemperatures.get(shiftDay(localDay, -1))
    const fatigue = clamp(Math.round(scenario.baseline + (earlierTemp - 20) * scenario.temperatureWeight
      + (previousStress - 1) * scenario.stressWeight + (random() - .5) * 2.4), 0, 4)
    const stress = Math.floor(random() * 3)
    const sleep = clamp(Math.round(1.2 - .3 * (previousStress - 1) + (random() - .5) * 2.4), 0, 2)
    const activity = Math.floor(random() * 3)
    const symptoms = fatigue >= 3 ? ['fatigue'] : random() < .29 ? ['tingling'] : []
    // Independent synthetic assumptions preserve the original diary and fatigue sequence.
    pain = symptomRandom() < .27 + .16 * (previousActivity - 1) + .23 * Number(pain)
    stiffness = symptomRandom() < .27 + .12 * (1 - previousActivity) + .15 * Number(stiffness)
    if (pain) symptoms.push('pain')
    if (stiffness) symptoms.push('stiffness')
    previousStress = stress
    previousActivity = activity
    // Skip whole entries as well as individual answers, independently of UI permissions.
    if (random() < .065) continue
    const answers = { symptoms, fatigue, sleep, stress, activity }
    for (const field of Object.keys(answers)) if (random() < .07) answers[field] = null
    const savedAt = localDay + 'T18:15:00.000Z'
    days.push({ localDay, revisions: [{ revision: 1, savedAt, availableAt: savedAt, answers }] })
  }
  return days
}
