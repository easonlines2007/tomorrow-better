import { writeProtected } from '../src/storageCrypto.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { CONSENT_VERSION } from '../src/consent/permissions.js'
import { requestResult, runTransaction } from '../src/database.js'
import { loadDemo } from '../src/demo/demoStore.js'
import { DEMO_TIME } from '../src/demo/scenarios.js'
import { calculatePersonalBaseline } from '../src/prediction/baseline.js'
import { readPersonalBaseline } from '../src/prediction/baselineStore.js'
import { createProfile, setConsent } from '../src/profiles/profileStore.js'
import { selectWeatherCity } from '../src/weather/weatherStore.js'

const decisions = (...purposes) => purposes.map(purpose => ({ purpose, enabled: true, version: CONSENT_VERSION }))
const profile = { personId: 'synthetic-a', weatherCityId: 'barcelona', consentDecisions: decisions('diary', 'weather') }
const date = day => `2026-03-${day}`
const at = (day, time = '18:00') => `${date(day)}T${time}:00.000Z`

function day(inputDay, fatigue, { availableAt, personId = profile.personId } = {}) {
  const savedAt = at(inputDay)
  return {
    personId, localDay: date(inputDay),
    revisions: [{ revision: 1, savedAt, ...(availableAt && { availableAt }), answers: { fatigue, sleep: null, stress: 1 } }],
  }
}

function correction(record, availableAt, fatigue) {
  return {
    ...record,
    revisions: [...record.revisions, { revision: 2, savedAt: '2026-12-03T17:00:00.000Z',
      availableAt, answers: { fatigue, sleep: 1, stress: 0 } }],
  }
}

function hour(validAt, availableAt, temperatureC, cityId = 'barcelona', personId = profile.personId) {
  return { personId, cityId, source: 'open-meteo', validAt, availableAt, temperatureC }
}

test('cutoff replay uses known revisions, exact next days, and weather known at the input', () => {
  const march27 = day(27, 1)
  const march28 = day(28, 3)
  const march30 = day(30, 2)
  const march31 = day(31, 0)
  const cutoff = at(31, '19:00')
  const diaryDays = [march31, march27, march30, march28, day(29, 4, { personId: 'synthetic-b' })]
  const weatherHours = [hour(at(27, '17:00'), at(27, '17:30'), 12)]
  const calculate = (days, hours, requestedCutoff = cutoff) =>
    calculatePersonalBaseline({ profile, cutoff: requestedCutoff, diaryDays: days, weatherHours: hours })
  const initial = calculate(diaryDays, weatherHours)
  assert.equal(initial.validPairCount, 2)
  assert.equal(initial.highFatigueCount, 1)
  assert.equal(initial.highFatigueRate, .5)
  assert.deepEqual(initial.reasons, ['below-minimum-pairs'])
  assert.deepEqual(initial.decisions.map(row => [row.inputDay, row.targetDay, row.reason]), [
    [date(27), date(28), 'paired'],
    [date(28), date(29), 'target-missing'],
    [date(30), date(31), 'paired'],
  ])
  assert.equal(initial.pairs[0].features.temperatureC, 12)
  assert.equal(initial.pairs[1].weather.status, 'missing')
  assert.equal(initial.current.features.fatigue, 0)
  assert.equal(initial.targetDay, '2026-04-01')

  const after = '2026-04-01T10:00:00.000Z'
  const revised = diaryDays.map(row => row === march28 ? correction(row, after, 0) : row)
  const extraWeather = [
    hour(at(27, '17:00'), at(27, '19:00'), 50),
    hour(at(27, '19:00'), at(27, '17:00'), 51),
    hour(at(27, '17:30'), '2026-04-01T09:00:00.000Z', 52),
    hour(at(27, '17:45'), at(27, '17:45'), 53, 'girona'),
    hour(at(27, '17:55'), at(27, '17:55'), 54, 'barcelona', 'synthetic-b'),
  ]
  assert.deepEqual(calculate(revised, [...weatherHours, ...extraWeather]), initial)
  const later = calculate(revised, [...weatherHours, ...extraWeather], after)
  assert.equal(later.pairs[0].labelRevision, 2)
  assert.equal(later.highFatigueRate, 0)
  assert.ok(later.reasons.includes('single-label'))
  assert.equal(calculate(diaryDays, weatherHours, at(31, '17:59')).validPairCount, 1)
})

test('Madrid evening boundary, unavailable answers and withdrawal have distinct results', () => {
  const diaryDays = [
    day(27, 2),
    day(28, null), // An evening check-in with an omitted rating.
    day(29, 4, { availableAt: at(29, '15:59') }), // 17:59 after the clock change.
    day(30, 0, { availableAt: at(30, '16:00') }), // 18:00 after the clock change.
    day(31, 4, { availableAt: at(31, '16:00') }),
  ]
  const weatherHours = [hour(at(30, '15:00'), at(30, '15:30'), 17)]
  const run = permission => calculatePersonalBaseline({
    profile: { ...profile, consentDecisions: decisions(...permission) },
    cutoff: at(31), diaryDays, weatherHours,
  })
  const result = run(['diary', 'weather'])
  assert.deepEqual(result.decisions.map(row => row.reason),
    ['target-fatigue-missing', 'input-fatigue-missing', 'input-evening-missing', 'paired'])
  assert.equal(result.highFatigueRate, 1)
  assert.equal(result.pairs[0].features.temperatureC, 17)
  assert.equal(run(['diary']).pairs[0].weather.status, 'disabled')
  assert.equal(run(['diary']).pairs[0].features.temperatureC, null)
  assert.deepEqual(run(['weather']).reasons, ['diary-disabled'])
  const knownMorning = calculatePersonalBaseline({
    profile, cutoff: at(29), diaryDays: [day(28, 2), diaryDays[2]],
  })
  assert.equal(knownMorning.decisions[0].reason, 'target-evening-missing')
})

test('symptom labels survive skipped fatigue, while skipped symptoms and unavailable weather stay missing', () => {
  const diaryDays = [day(27, 1), day(28, null), day(29, 4), day(30, 2), day(31, 0)]
  diaryDays[1].revisions[0].answers.symptoms = []
  diaryDays[2].revisions[0].answers.symptoms = ['pain']
  diaryDays[4].revisions[0].answers.symptoms = []
  const observed = { ...hour(at(29, '17:00'), at(29, '17:30'), null), surfacePressureHpa: 1012 }
  const late = { ...observed, availableAt: at(29, '18:30'), surfacePressureHpa: 1020 }
  const result = calculatePersonalBaseline({ profile, cutoff: at(31), diaryDays, weatherHours: [observed, late] })
  assert.deepEqual(result.symptomPairs.map(row => [row.targetDay, row.symptoms]), [
    [date(28), []], [date(29), ['pain']], [date(31), []],
  ])
  assert.equal(result.symptomPairs[1].features.fatigue, null)
  assert.equal(result.symptomPairs[1].features.pain, 0)
  assert.equal(result.pairs[0].features.surfacePressureHpa, 1012)
  assert.equal(result.pairs[0].features.temperatureC, null)
  assert.equal(result.pairs[0].weather.status, 'used')
  assert.equal(result.current.features.recentFatigue, 3)
})

test('uses the selected person’s stored history and consent without initializing any weather cache', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: laia } = await loadDemo('laia')
  await assert.rejects(readPersonalBaseline(laia, DEMO_TIME), { name: 'NotAllowedError' })
  await setConsent(laia, 'diary', true)
  const withoutWeather = await readPersonalBaseline(laia)
  assert.ok(withoutWeather.validPairCount >= 28)
  assert.equal(withoutWeather.pairs[0].weather.status, 'disabled')
  await setConsent(laia, 'weather', true)
  await selectWeatherCity(laia, 'demo')
  const withWeather = await readPersonalBaseline(laia)
  assert.equal(withWeather.validPairCount, withoutWeather.validPairCount)
  assert.ok(withWeather.pairs.every(pair => pair.weather.status === 'used'))
  const count = await runTransaction('weatherHours', 'readonly', tx => requestResult(tx.objectStore('weatherHours').count()))
  assert.equal(count, 0)
  await setConsent(laia, 'weather', false)
  assert.deepEqual(await readPersonalBaseline(laia), withoutWeather)

  const { activePersonId: marc } = await loadDemo('marc')
  await setConsent(marc, 'diary', true)
  const second = await readPersonalBaseline(marc)
  assert.notEqual(second.highFatigueRate, withoutWeather.highFatigueRate)
  await assert.rejects(readPersonalBaseline(laia), { name: 'InvalidStateError' })
  const { activePersonId: blank } = await createProfile()
  await setConsent(blank, 'diary', true)
  const empty = await readPersonalBaseline(blank, DEMO_TIME)
  assert.equal(empty.highFatigueRate, null)
  assert.deepEqual(empty.reasons, ['no-valid-pairs', 'input-missing'])
})

test('ordinary profiles use only cached weather from their selected city, with no network fetch', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: personId } = await createProfile()
  await setConsent(personId, 'diary', true)
  await setConsent(personId, 'weather', true)
  await selectWeatherCity(personId, 'barcelona')
  await runTransaction(['diaryDays', 'weatherHours'], 'readwrite', async tx => {
    const journal = tx.objectStore('diaryDays')
    await writeProtected(journal, [day(27, 0, { personId })], 'add')
    await writeProtected(journal, [day(28, 3, { personId })], 'add')
    const weather = tx.objectStore('weatherHours')
    await writeProtected(weather, [hour(at(27, '17:00'), at(27, '17:30'), 12, 'barcelona', personId)], 'add')
    await writeProtected(weather, [hour(at(27, '17:30'), at(27, '18:30'), 13, 'barcelona', personId)], 'add')
    await writeProtected(weather, [hour(at(27, '17:45'), at(27, '17:55'), 14, 'girona', personId)], 'add')
  })
  const result = await readPersonalBaseline(personId, at(28))
  assert.equal(result.validPairCount, 1)
  assert.equal(result.pairs[0].features.temperatureC, 12)
  await selectWeatherCity(personId, 'girona')
  const selectedCity = await readPersonalBaseline(personId, at(28))
  assert.equal(selectedCity.pairs[0].features.temperatureC, 14)
})
