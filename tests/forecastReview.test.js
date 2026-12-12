import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { advanceDemoDay, loadDemo, resetDemo } from '../src/demo/demoStore.js'
import { DEMO_DAY } from '../src/demo/scenarios.js'
import { shiftDay } from '../src/calendar.js'
import { setConsent } from '../src/profiles/profileStore.js'
import { EMPTY_ANSWERS } from '../src/diary/answers.js'
import { getDiaryDay, listDiaryDays, saveDiaryDay } from '../src/diary/diaryStore.js'
import { accuracy, associations, pairedEntries } from '../src/prediction/review.js'
import { readResearchCsv } from '../src/sharing/researchStore.js'
import { forecastHours } from '../src/weather/openMeteo.js'
import { selectWeatherCity } from '../src/weather/weatherStore.js'
import { forecastForDay } from '../src/prediction/fatiguePredict.js'

const six = { fatigue: 6, stress: 4, sleep: 5.5, pulse: 78, steps: 12600, skin: 0.6 }
const tomorrow = shiftDay(DEMO_DAY, 1)
test('archived scores survive weather changes and pair exactly once with the latest next-day response', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: id } = await loadDemo('nora')
  for (const purpose of ['diary', 'weather', 'research']) await setConsent(id, purpose, true)
  await selectWeatherCity(id, 'demo')
  const save = (day, fatigue, revision) => saveDiaryDay(id, day, { ...EMPTY_ANSWERS, six: { ...six, fatigue } }, revision)
  const review = async () => pairedEntries(await listDiaryDays(id, DEMO_DAY, tomorrow))
  await save(DEMO_DAY, 4, 0)
  const record = await save(DEMO_DAY, 6, 1)
  const saved = record.revisions[1].forecast
  assert.equal(saved.tomorrow.day, tomorrow)
  assert.notEqual(saved.predicted, record.revisions[0].forecast.predicted)
  assert.equal(accuracy(await review()), null)
  await advanceDemoDay(id)
  await assert.rejects(advanceDemoDay(id))
  await save(tomorrow, 5, 0)
  await save(tomorrow, 7, 1)
  const pairs = await review()
  assert.equal(pairs[0].actual, 7)
  assert.equal(accuracy(pairs).count, 1)
  assert.equal(accuracy(pairs).baselineMae, 1)
  assert.equal(accuracy(pairs).mae, Math.abs(pairs[0].error))
  const options = { extended: true, weather: true }
  const csv = async opts => {
    const [header, ...rows] = (await readResearchCsv(id, opts)).csv.trim().split('\r\n')
    assert.ok(rows.every(row => row.split(',').length === header.split(',').length))
    const row = rows.find(row => row.startsWith(DEMO_DAY)).split(',')
    return Object.fromEntries(header.split(',').map((field, i) => [field, row[i]]))
  }
  const full = await csv(options)
  assert.equal(full.forecast_1_10, String(saved.predicted))
  assert.equal(full.actual_1_10, '7')
  assert.equal(full.weather_source, 'demo')
  assert.equal(full.target_date, tomorrow)
  assert.equal(full.outlook_date, tomorrow)
  assert.equal(full.sleep_hours, '5.5')
  assert.equal(full.absolute_error, String(Math.abs(pairs[0].error)))
  assert.equal((await csv({ extended: true })).forecast_1_10, '')
  await setConsent(id, 'weather', false)
  await assert.rejects(readResearchCsv(id, options), { name: 'NotAllowedError' })
  assert.deepEqual((await getDiaryDay(id, DEMO_DAY)).revisions[1].forecast, saved)
  await resetDemo(id)
  assert.deepEqual(await review(), [])
})

test('personal comparisons exclude ties with too few observations, missing outcomes and unapproved weather', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ six: { sleep: i < 5 ? 5 : 8 },
    actual: i < 5 ? 7 : 4, forecast: { environment: { temperatureC: i } } }))
  assert.deepEqual(associations(rows, false), [{ key: 'sleep', threshold: 5, difference: -3, lower: 5, higher: 5 }])
  assert.equal(associations(rows, true).length, 2)
  rows[0].actual = null
  assert.deepEqual(associations(rows, true), [])
})

test('tomorrow is selected by local evening across DST; future readings cannot become current observations', () => {
  const start = Date.parse('2026-03-28T12:00:00Z')
  const series = Array.from({ length: 48 }, (_, i) => i)
  const hourly = { time: series.map(i => start / 1000 + i * 3600), temperature_2m: series,
    relative_humidity_2m: series.map(() => 60), surface_pressure: series.map(() => 1000) }
  const hours = forecastHours({ hourly }, new Date(start).toISOString())
  assert.equal(hours.length, 1)
  assert.equal(hours[0].temperatureC, 0)
  assert.equal(hours[0].tomorrow.temperatureC, 28)
  const localDay = '2026-03-28'
  const record = { localDay, revisions: [{ answers: { six } }] }
  const snapshot = { ...hours[0], temperatureC: 20, maxSixHourChangeC: 6 }
  const result = forecastForDay(record, localDay, snapshot)
  assert.equal(result.projected.day, '2026-03-29')
  assert.notEqual(result.currentWeatherScore, result.score)
  snapshot.tomorrow.day = '2026-03-30'
  assert.equal(forecastForDay(record, localDay, snapshot).score, result.currentWeatherScore)
})
