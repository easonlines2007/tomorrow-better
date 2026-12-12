import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { profileInstant, shiftDay } from '../src/calendar.js'
import { loadDemo, resetDemo } from '../src/demo/demoStore.js'
import { DEMO_DAY, DEMO_TIME, HISTORY_LENGTH, generateDemoDiary, generateDemoWeather } from '../src/demo/scenarios.js'
import { EMPTY_ANSWERS } from '../src/diary/answers.js'
import { getDiaryDay, listDiaryDays, saveDiaryDay } from '../src/diary/diaryStore.js'
import { createProfile, hasConsent, loadProfiles, selectProfile, setConsent } from '../src/profiles/profileStore.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
})

test('two seeded 90-day scenarios repeat exactly, including missing days, answers and hourly weather', () => {
  const first = shiftDay(DEMO_DAY, -HISTORY_LENGTH)
  for (const id of ['laia', 'marc']) {
    const days = generateDemoDiary(id)
    assert.ok(isDeepStrictEqual(days, generateDemoDiary(id)))
    assert.ok(days.length < HISTORY_LENGTH && days.length > 60)
    assert.ok(days.every(row => row.localDay >= first && row.localDay < DEMO_DAY))
    assert.ok(days.some(row => Object.values(row.revisions[0].answers).includes(null)))
  }
  assert.ok(!isDeepStrictEqual(generateDemoDiary('laia'), generateDemoDiary('marc')))
  assert.deepEqual(generateDemoDiary('nou'), [])
  assert.ok(isDeepStrictEqual(generateDemoWeather(), generateDemoWeather()))
})

test('consent initializes only the selected diary, switching preserves edits and reset restores its own history', async () => {
  const { activePersonId: a } = await loadDemo('laia')
  assert.equal(await hasConsent(a, 'diary'), false)
  await assert.rejects(getDiaryDay(a, DEMO_DAY), { name: 'NotAllowedError' })
  await setConsent(a, 'diary', true)
  const first = shiftDay(DEMO_DAY, -90)
  const initial = await listDiaryDays(a, first, DEMO_DAY)
  assert.equal(initial.length, generateDemoDiary('laia').length)
  const saved = await saveDiaryDay(a, DEMO_DAY, EMPTY_ANSWERS, 0)
  assert.equal(saved.revisions[0].availableAt, '2026-12-01T18:00:00.001Z')
  const { activePersonId: b } = await loadDemo('marc')
  await setConsent(b, 'diary', true)
  const other = await listDiaryDays(b, first, DEMO_DAY)
  assert.equal((await loadDemo('laia')).activePersonId, a)
  assert.deepEqual(await getDiaryDay(a, DEMO_DAY), saved)
  const { profiles } = await resetDemo(a)
  assert.equal(profileInstant(profiles.find(item => item.personId === a)), DEMO_TIME)
  assert.equal(await getDiaryDay(a, DEMO_DAY), null)
  assert.ok(isDeepStrictEqual(await listDiaryDays(a, first, DEMO_DAY), initial))
  await assert.rejects(saveDiaryDay(a, DEMO_DAY, EMPTY_ANSWERS, 0, 0), { name: 'ConflictError' })
  await selectProfile(b)
  assert.ok(isDeepStrictEqual(await listDiaryDays(b, first, DEMO_DAY), other))
  const { activePersonId: blank } = await loadDemo('nou')
  await setConsent(blank, 'diary', true)
  assert.deepEqual(await listDiaryDays(blank, first, DEMO_DAY), [])
  const { activePersonId: ordinary } = await createProfile()
  const profile = (await loadProfiles()).profiles.find(item => item.personId === ordinary)
  assert.equal(profileInstant(profile, 0), '1970-01-01T00:00:00.000Z')
})

test('personal and presentation diaries stay separate across switching, revocation and reset', async () => {
  const { openPresentation, advanceDemoDay } = await import('../src/demo/demoStore.js')
  const { readLedger } = await import('../src/ledger/ledgerStore.js')
  const { financialSummary } = await import('../src/ledger/reimbursements.js')
  const { readForecast } = await import('../src/prediction/forecastStore.js')
  const { activePersonId: personal, profiles } = await createProfile({ startDiary: true })
  assert.equal(await hasConsent(personal, 'diary'), true)
  for (const purpose of ['research', 'weather', 'ledger']) assert.equal(await hasConsent(personal, purpose), false)
  const day = profiles[0].createdDay
  assert.equal(await getDiaryDay(personal, day), null)
  const own = await saveDiaryDay(personal, day, { ...EMPTY_ANSWERS, symptoms: ['pain'] }, 0)
  const { activePersonId: marc } = await openPresentation()
  assert.notEqual(marc, personal)
  assert.equal(await hasConsent(marc, 'research'), false)
  assert.equal(financialSummary(await readLedger(marc)).netCents, 4000)
  const forecast = await readForecast(marc, DEMO_DAY)
  assert.equal(forecast.personal.count, 30)
  assert.equal(forecast.tomorrow_fatigue, forecast.savedScore)
  await advanceDemoDay(marc)
  assert.equal(await getDiaryDay(marc, shiftDay(DEMO_DAY, 1)), null)
  await assert.rejects(advanceDemoDay(marc))
  await resetDemo(marc)
  const today = await getDiaryDay(marc, DEMO_DAY)
  await assert.rejects(saveDiaryDay(marc, DEMO_DAY, EMPTY_ANSWERS, 1, 0), { name: 'ConflictError' })
  await saveDiaryDay(marc, DEMO_DAY, EMPTY_ANSWERS, 1, 1)
  await setConsent(marc, 'weather', false)
  await selectProfile(personal)
  assert.deepEqual(await getDiaryDay(personal, day), own)
  assert.equal((await openPresentation()).activePersonId, marc)
  assert.equal((await getDiaryDay(marc, DEMO_DAY)).revisions.length, 2)
  assert.equal(await hasConsent(marc, 'weather'), false)
  await resetDemo(marc)
  assert.equal(await hasConsent(marc, 'weather'), false)
  assert.deepEqual((await getDiaryDay(marc, DEMO_DAY)).revisions[0].answers, today.revisions[0].answers)
  assert.equal(financialSummary(await readLedger(marc)).netCents, 4000)
  await selectProfile(personal)
  assert.deepEqual(await getDiaryDay(personal, day), own)
})
