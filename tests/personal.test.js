import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { shiftDay } from '../src/calendar.js'
import { loadDemo } from '../src/demo/demoStore.js'
import { DEMO_DAY } from '../src/demo/scenarios.js'
import { setConsent } from '../src/profiles/profileStore.js'
import { EMPTY_ANSWERS, normalizeAnswers } from '../src/diary/answers.js'
import { guidance } from '../src/diary/symptomChanges.js'
import { saveDiaryDay, getDiaryDay } from '../src/diary/diaryStore.js'
import { selectWeatherCity } from '../src/weather/weatherStore.js'
import { personalForecast } from '../src/prediction/personal.js'
import { readForecast } from '../src/prediction/forecastStore.js'
import { readClinicReport } from '../src/sharing/clinicStore.js'

const six = { fatigue: 6, stress: 4, sleep: 5.5, pulse: 78, steps: 12600, skin: 0.6 }
function row(offset, fatigue, personId = 'a') {
  const localDay = shiftDay(DEMO_DAY, offset)
  return { personId, localDay, revisions: [{ savedAt: localDay + 'T20:00:00Z', answers: { six: { ...six, fatigue } } }] }
}

test('same inputs yield different personal corrections without borrowing future, missing, legacy or other profiles', () => {
  const forecast = rows => personalForecast('a', DEMO_DAY, [...rows, row(0, 6)])
  const history = fatigue => Array.from({ length: 10 }, (_, i) => row(-1 - i, fatigue))
  const low = forecast(history(2))
  const high = forecast(history(10))
  assert.ok(low.personal.bias < 0 && high.personal.bias > 0)
  assert.ok(low.tomorrow_fatigue < high.tomorrow_fatigue)
  const legacy = row(-8, 1)
  legacy.revisions[0].answers = { fatigue: 1 }
  const sparse = [...history(2).slice(0, 6), legacy, row(-7, 9, 'b'), row(1, 10), row(-91, 8)]
  assert.equal(forecast(sparse).personal.count, 6)
  assert.equal(forecast(sparse).personal.bias, 0)
  assert.equal(forecast(sparse).tomorrow_fatigue, 6.8)
})

test('personal daylight adjustment is explained, matches the clinic and disappears on withdrawal', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: id } = await loadDemo('nora')
  await setConsent(id, 'diary', true)
  await setConsent(id, 'weather', true)
  await selectWeatherCity(id, 'demo')
  await saveDiaryDay(id, DEMO_DAY, { ...EMPTY_ANSWERS, six, changes: ['heat'] }, 0)
  const estimate = await readForecast(id, DEMO_DAY)
  assert.equal(estimate.personal.count, 42)
  assert.equal(estimate.personal.daylightCount, 42)
  assert.ok(Math.abs(estimate.personal.daylightChange) > 0)
  assert.equal(estimate.outlook.day, estimate.targetDay)
  assert.deepEqual((await readClinicReport(id, DEMO_DAY, 7, { prediction: true })).prediction, estimate)
  await setConsent(id, 'weather', false)
  const journal = await readForecast(id, DEMO_DAY)
  assert.equal(journal.personal.count, 42)
  assert.equal(journal.personal.daylightChange, null)
  assert.equal(journal.outlook, null)
  assert.equal(journal.weatherFactors, undefined)
  assert.deepEqual((await getDiaryDay(id, DEMO_DAY)).revisions[0].answers.changes, ['heat'])
  await saveDiaryDay(id, DEMO_DAY, { ...EMPTY_ANSWERS, changes: ['persistent'] }, 1)
  const missing = await readForecast(id, DEMO_DAY)
  assert.equal(missing.status, 'incomplete')
  assert.equal(guidance(missing.flags), 'clinical')
})

test('urgent and clinical prompts take precedence over heat and never require a fatigue score', () => {
  assert.equal(guidance([]), null)
  assert.equal(guidance(['heat']), 'heat')
  assert.equal(guidance(['heat', 'newOrWorse']), 'clinical')
  assert.equal(guidance(['persistent', 'heat', 'severe']), 'emergency')
  assert.throws(() => normalizeAnswers({ ...EMPTY_ANSWERS, changes: ['unknown'] }))
})
