import { selectWeatherCity } from '../src/weather/weatherStore.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { requestResult, runTransaction } from '../src/database.js'
import { loadDemo } from '../src/demo/demoStore.js'
import { clearProfile, setConsent } from '../src/profiles/profileStore.js'
import { summarizeWeather } from '../src/weather/snapshot.js'
import { readWeatherAt } from '../src/weather/weatherStore.js'
import { getDiaryDay } from '../src/diary/diaryStore.js'
import { EMPTY_ANSWERS } from '../src/diary/answers.js'

function hour(validAt, temperatureC, availableAt = validAt) {
  return { validAt, availableAt, temperatureC, relativeHumidityPct: 65, surfacePressureHpa: 1002, source: 'demo', cityId: 'barcelona' }
}

test('maximum uses exact pairs and only observations or revisions available at cutoff', () => {
  const at = h => '2026-12-01T' + h + ':00:00Z'
  const rows = [hour(at('00'), 10), hour(at('01'), 12), hour(at('06'), 14), hour(at('07'), 4),
    hour(at('01'), 2, at('09')), hour(at('12'), 40, at('06'))]
  const first = summarizeWeather(rows, at('08'))
  assert.equal(first.maxSixHourChangeC, 8)
  assert.equal(first.temperatureC, 4)
  const corrected = summarizeWeather(rows, at('10'))
  assert.equal(corrected.maxSixHourChangeC, 4)
  assert.equal(corrected.availableAt, new Date(at('09')).toISOString())
  assert.equal(summarizeWeather([hour(at('01'), 1), hour(at('06'), 9)], at('07')).maxSixHourChangeC, null)
  assert.equal(summarizeWeather([hour(at('00'), null), hour(at('06'), 0)], at('07')).maxSixHourChangeC, null)
  assert.equal(summarizeWeather([hour(at('00'), 0), hour(at('06'), 0)], at('07')).maxSixHourChangeC, 0)
})

test('six elapsed hours work across midnight and both Madrid clock changes', () => {
  for (const [a,b] of [
    ['2026-11-30T21:00:00+01:00', '2026-12-01T03:00:00+01:00'],
    ['2026-03-29T00:00:00+01:00', '2026-03-29T07:00:00+02:00'],
    ['2026-10-25T00:00:00+02:00', '2026-10-25T05:00:00+01:00'],
  ]) assert.equal(summarizeWeather([hour(a, 10), hour(b, 3)], b).maxSixHourChangeC, 7)
})

test('demo cache is scoped by person, as-of time and current permission', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: id } = await loadDemo('laia')
  assert.equal(await readWeatherAt(id), null)
  await setConsent(id, 'weather', true)
  await selectWeatherCity(id, 'demo')
  const latest = await readWeatherAt(id)
  assert.equal(latest.source, 'demo')
  assert.ok(Number.isFinite(latest.maxSixHourChangeC))
  const cutoff = '2026-10-25T01:30:00.000Z'
  const past = await readWeatherAt(id, cutoff)
  assert.ok(past.validAt <= cutoff && past.availableAt <= cutoff)
  const count = () => runTransaction('weatherHours', 'readonly', tx => requestResult(tx.objectStore('weatherHours').count()))
  const cached = await count()
  assert.ok(cached > 0)
  await setConsent(id, 'weather', false)
  assert.equal(await readWeatherAt(id), null)
  assert.equal(await count(), cached)
  await clearProfile(id)
  assert.equal(await count(), 0)
})

test('adding the weather cache to a v3 diary preserves the selected profile and its revisions', async () => {
  globalThis.indexedDB = new IDBFactory()
  const personId = 'v3-example'
  const localDay = '2026-11-30'
  const savedAt = localDay + 'T18:00:00.000Z'
  const row = { personId, localDay, revisions: [{ revision: 1, savedAt, answers: EMPTY_ANSWERS }] }
  const request = indexedDB.open('dema-millor', 3)
  request.onupgradeneeded = () => {
    const db = request.result
    db.createObjectStore('profiles', { keyPath: 'personId' }).add({
      personId, name: 'Perfil A', createdAt: savedAt, createdDay: localDay,
      consentDecisions: [{ purpose: 'diary', enabled: true, version: 1, decidedAt: savedAt }],
    })
    db.createObjectStore('settings').put(personId, 'activePersonId')
    const days = db.createObjectStore('diaryDays', { keyPath: ['personId', 'localDay'] })
    days.createIndex('byPerson', 'personId')
    days.add(row)
  }
  const old = await requestResult(request)
  old.close()
  assert.equal(await readWeatherAt(personId), null)
  assert.deepEqual(await getDiaryDay(personId, localDay), row)
})
