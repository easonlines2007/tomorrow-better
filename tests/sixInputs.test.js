import { selectWeatherCity } from '../src/weather/weatherStore.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { forecastForDay, predictFatigue } from '../src/prediction/fatiguePredict.js'
import { loadDemo } from '../src/demo/demoStore.js'
import { DEMO_DAY } from '../src/demo/scenarios.js'
import { EMPTY_ANSWERS } from '../src/diary/answers.js'
import { getDiaryDay, saveDiaryDay } from '../src/diary/diaryStore.js'
import { setConsent } from '../src/profiles/profileStore.js'
import { readClinicReport } from '../src/sharing/clinicStore.js'
import { mockWearable } from '../src/wearable/wearableData.js'

const six = { fatigue: 6, stress: 4, sleep: 5.5, pulse: 78, steps: 12600, skin: 0.6 }

test('synthetic six-input model uses the exported Python transformations and units', () => {
  const forecast = predictFatigue(six)
  assert.equal(forecast.tomorrow_fatigue, 6.8)
  assert.equal(forecast.change_vs_today, 0.8)
  assert.equal(forecast.factors.length, 6)
  assert.equal(forecast.factors[0].key, 'fatigue')
  assert.equal(predictFatigue({ ...six, fatigue: 2 }).tomorrow_fatigue, 4.4)
  assert.equal(predictFatigue({ ...six, sleep: 8 }).score, predictFatigue({ ...six, sleep: 7 }).score)
  assert.equal(predictFatigue({ ...six, steps: 0 }).score, predictFatigue({ ...six, steps: 8000 }).score)
  for (const bad of [{ stress: 0 }, { skin: 36 }, { temperatureC: 25 }, { fatigue: 0 },
    { steps: 4.5 }, { pulse: null }, { sleep: NaN }]) {
    assert.throws(() => predictFatigue({ ...six, ...bad }))
  }
})

test('old ratings, previous days and incomplete revisions cannot manufacture forecasts', () => {
  const day = '2026-12-31'
  const record = { localDay: day, revisions: [{ answers: { ...EMPTY_ANSWERS, fatigue: 3 } }] }
  assert.equal(forecastForDay(record, day).status, 'incomplete')
  record.revisions.push({ answers: { six } })
  assert.equal(forecastForDay(record, day).targetDay, '2027-01-01')
  assert.equal(forecastForDay(record, '2027-01-01').status, 'incomplete')
  record.revisions.push({ answers: { six: { ...six, pulse: null } } })
  assert.deepEqual(forecastForDay(record, day).missing, ['pulse'])
})

test('first entry works without history, survives edits, respects consent and matches clinic', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: id } = await loadDemo('nou')
  await setConsent(id, 'diary', true)
  assert.equal(await getDiaryDay(id, DEMO_DAY), null)
  const inputs = { ...mockWearable({ demo: { scenarioId: 'nou' } }), fatigue: 6, stress: 4 }
  const record = await saveDiaryDay(id, DEMO_DAY, { ...EMPTY_ANSWERS, six: inputs }, 0)
  assert.deepEqual(record.revisions[0].answers.six, six)
  const clinic = async () => (await readClinicReport(id, DEMO_DAY, 7, { prediction: true })).prediction
  const forecast = forecastForDay(await getDiaryDay(id, DEMO_DAY), DEMO_DAY)
  assert.equal(forecast.tomorrow_fatigue, 6.8)
  assert.equal((await clinic()).tomorrow_fatigue, forecast.tomorrow_fatigue)
  assert.equal((await clinic()).personal.count, 0)
  await setConsent(id, 'weather', true)
  await selectWeatherCity(id, 'demo')
  const adjusted = await clinic()
  assert.equal(adjusted.tomorrow_fatigue, 7.3)
  assert.equal(adjusted.weatherChange, 0.5)
  assert.equal(adjusted.change_vs_today, 1.3)
  await setConsent(id, 'weather', false)
  assert.equal((await clinic()).tomorrow_fatigue, forecast.tomorrow_fatigue)
  assert.equal((await clinic()).weatherFactors, undefined)
  const edited = await saveDiaryDay(id, DEMO_DAY, { ...EMPTY_ANSWERS, six: { ...six, sleep: 8 } }, 1)
  assert.equal(edited.revisions.length, 2)
  assert.equal((await clinic()).tomorrow_fatigue, 6.2)
  await setConsent(id, 'diary', false)
  assert.equal(await clinic(), null)
  await assert.rejects(getDiaryDay(id, DEMO_DAY), { name: 'NotAllowedError' })
})

test('all four weather inputs affect the score, partial snapshots fall back to the base', () => {
  const record = { localDay: DEMO_DAY, revisions: [{ answers: { six } }] }
  const predict = snapshot => forecastForDay(record, DEMO_DAY, snapshot)
  const weather = { temperatureC: 21, relativeHumidityPct: 59, surfacePressureHpa: 1003, maxSixHourChangeC: 5.6 }
  const result = predict(weather)
  for (const key of Object.keys(weather)) {
    assert.notEqual(predict({ ...weather, [key]: weather[key] + 0.5 }).score, result.score)
    assert.deepEqual(predict({ ...weather, [key]: null }), predict())
  }
  assert.equal(result.score, predict().score + result.weatherFactors.reduce((sum, f) => sum + f.contribution, 0))
  const extreme = { temperatureC: 40, relativeHumidityPct: 95, surfacePressureHpa: 940, maxSixHourChangeC: 0 }
  record.revisions[0].answers.six = { ...six, fatigue: 10, stress: 5, sleep: 1 }
  assert.equal(predict(extreme).score, 10)
})
