import { readFileSync } from 'node:fs'
import { shiftDay } from '../src/calendar.js'
import { personalForecast } from '../src/prediction/personal.js'
import { predictFatigue } from '../src/prediction/fatiguePredict.js'
import { summarizeWeather } from '../src/weather/snapshot.js'

// The exported Dema test split is ordered by synthetic identity, then date.
// Each 90-day series has 89 labelled inputs. No weather was supplied with it.
const [header, ...lines] = readFileSync(new URL('../tests/fixtures/syntheticSix.csv', import.meta.url), 'utf8')
  .trim().split(/\r?\n/)
const keys = header.split(',').slice(0, 6)
const days = 89
const people = 60
if (lines.length !== people * days) throw new Error('Unexpected holdout size')
const data = lines.map(line => {
  const values = line.split(',').map(Number)
  return { six: Object.fromEntries(keys.map((key, index) => [key, values[index]])), actual: values[6] }
})

// Independent synthetic summer weather. This stress test measures sensitivity to
// unrelated weather, not whether weather predicts fatigue in patients.
function syntheticWeather(i, person) {
  const phase = i / 3 + person
  return { temperatureC: 25 + 6 * Math.sin(phase), surfacePressureHpa: 1005 + 6 * Math.cos(phase),
    relativeHumidityPct: 60 + 12 * Math.cos(i + person), maxSixHourChangeC: 5 + Math.sin(phase),
    daylightHours: 15 - 1.8 * (i / days) ** 2 }
}

const errors = { repeatToday: [], six: [], personalOnly: [], currentWeather: [], combined: [] }
for (let person = 0; person < people; person++) {
  const rows = data.slice(person * days, (person + 1) * days)
  const records = []
  const hours = []
  for (const [i, { six, actual }] of rows.entries()) {
    if (i && rows[i - 1].actual !== six.fatigue) throw new Error('Discontinuous test series')
    const day = shiftDay('2026-06-01', i)
    const savedAt = day + 'T18:00:00.000Z'
    records.push({ personId: person, localDay: day, revisions: [{ savedAt, answers: { six } }] })
    const now = syntheticWeather(i, person)
    const tomorrow = { day: shiftDay(day, 1), ...syntheticWeather(i + 1, person) }
    const common = { personId: person, source: 'demo', cityId: 'test' }
    for (const [time, temperatureC] of [['12', now.temperatureC - now.maxSixHourChangeC], ['18', now.temperatureC]]) {
      const validAt = day + 'T' + time + ':00:00.000Z'
      hours.push({ ...common, ...now, temperatureC, validAt, availableAt: validAt, tomorrow })
    }
    if (i < days - 21) continue
    const snapshot = summarizeWeather(hours.slice(-4), savedAt)
    const diary = personalForecast(person, day, records, null)
    const current = personalForecast(person, day, records, { ...snapshot, tomorrow: null },
      hours.map(hour => ({ ...hour, tomorrow: null })))
    const combined = personalForecast(person, day, records, snapshot, hours)
    const scores = { repeatToday: six.fatigue, six: predictFatigue(six).score,
      personalOnly: diary.score, currentWeather: current.score, combined: combined.score }
    for (const [name, score] of Object.entries(scores)) {
      if (!Number.isFinite(score)) throw new Error('Missing prediction')
      errors[name].push(score - actual)
    }
  }
}
const mean = xs => xs.reduce((sum, v) => sum + v, 0) / xs.length
const metrics = Object.fromEntries(Object.entries(errors).map(([key, values]) => [key, {
  mae: +mean(values.map(Math.abs)).toFixed(4), bias: +mean(values).toFixed(4),
}]))
console.log(JSON.stringify({ people, daysPerPerson: 21, count: errors.combined.length,
  weather: 'unrelated synthetic stress test', metrics }, null, 2))
