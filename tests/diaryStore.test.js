import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import { requestResult, runTransaction } from '../src/database.js'
import { madridCalendarDay } from '../src/calendar.js'
import { EMPTY_ANSWERS } from '../src/diary/answers.js'
import { getDiaryDay, saveDiaryDay } from '../src/diary/diaryStore.js'
import { clearProfile, createProfile, loadProfiles, selectProfile, setConsent } from '../src/profiles/profileStore.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

async function newDiary() {
  const { activePersonId } = await createProfile()
  await setConsent(activePersonId, 'diary', true)
  return activePersonId
}

test('opening a v2 profile preserves its consent, selection and profile fields', async () => {
  const personId = 'synthetic-v2'
  const createdAt = '2026-03-29T22:15:00.000Z'
  const profile = {
    personId, name: 'Perfil A', createdAt, createdDay: '2026-03-30',
    consentDecisions: [{ purpose: 'diary', enabled: true, version: 1, decidedAt: createdAt }],
  }
  const previous = indexedDB.open('dema-millor', 2)
  previous.onupgradeneeded = () => {
    previous.result.createObjectStore('profiles', { keyPath: 'personId' }).add(profile)
    previous.result.createObjectStore('settings').put(personId, 'activePersonId')
  }
  const v2 = await requestResult(previous)
  v2.close()
  assert.equal(await getDiaryDay(personId, profile.createdDay), null)
  assert.deepEqual(await loadProfiles(), { profiles: [profile], activePersonId: personId })
})

test('one Madrid day keeps ordered revisions and distinguishes skip from no symptoms', async () => {
  const id = await newDiary()
  const day = madridCalendarDay(Date.now())
  assert.equal(await getDiaryDay(id, day), null)
  const first = await saveDiaryDay(id, day, EMPTY_ANSWERS, 0)
  const corrected = { ...EMPTY_ANSWERS, symptoms: [], fatigue: 0 }
  const second = await saveDiaryDay(id, day, corrected, 1)
  assert.deepEqual(second.revisions.map(entry => entry.revision), [1, 2])
  assert.deepEqual(second.revisions[0], first.revisions[0])
  assert.equal(first.revisions[0].answers.symptoms, null)
  assert.deepEqual(second.revisions[1].answers, corrected)
  for (const { savedAt } of second.revisions) {
    assert.equal(new Date(savedAt).toISOString(), savedAt)
    assert.equal(madridCalendarDay(savedAt), day)
  }
  assert.deepEqual(await saveDiaryDay(id, day, corrected, 1), second)
  assert.deepEqual(await getDiaryDay(id, day), second)
  await assert.rejects(saveDiaryDay(id, day, { ...corrected, fatigue: 5 }, 2), TypeError)
  await assert.rejects(saveDiaryDay(id, '2000-01-01', corrected, 0), { name: 'DayChangedError' })
  assert.equal(await getDiaryDay(id, '2000-01-01'), null)
})

test('simultaneous differing edits at one base revision commit only once', async () => {
  const id = await newDiary()
  const day = madridCalendarDay(Date.now())
  const attempts = await Promise.allSettled([0, 1].map(fatigue =>
    saveDiaryDay(id, day, { ...EMPTY_ANSWERS, fatigue }, 0)))
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(attempts.find(result => result.status === 'rejected').reason.name, 'ConflictError')
  assert.equal((await getDiaryDay(id, day)).revisions.length, 1)
})

test('revocation blocks stale forms and clearing a profile only erases its diary', async () => {
  const day = madridCalendarDay(Date.now())
  const a = await newDiary()
  await saveDiaryDay(a, day, EMPTY_ANSWERS, 0)
  const b = await newDiary()
  const bDay = await saveDiaryDay(b, day, EMPTY_ANSWERS, 0)
  await assert.rejects(getDiaryDay(a, day), { name: 'InvalidStateError' })
  await assert.rejects(saveDiaryDay(a, day, EMPTY_ANSWERS, 1), { name: 'InvalidStateError' })
  await selectProfile(a)
  await setConsent(a, 'diary', false)
  await assert.rejects(getDiaryDay(a, day), { name: 'NotAllowedError' })
  await assert.rejects(saveDiaryDay(a, day, EMPTY_ANSWERS, 1), { name: 'NotAllowedError' })
  await clearProfile(a)
  const keys = await runTransaction('diaryDays', 'readonly', tx =>
    requestResult(tx.objectStore('diaryDays').getAllKeys()))
  assert.deepEqual(keys, [[b, day]])
  assert.deepEqual(await getDiaryDay(b, day), bDay)
})
