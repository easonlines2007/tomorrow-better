import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { madridCalendarDay, shiftDay } from '../src/calendar.js'
import { requestResult, runTransaction } from '../src/database.js'
import { loadDemo, resetDemo } from '../src/demo/demoStore.js'
import { DEMO_DAY } from '../src/demo/scenarios.js'
import { deleteVoiceNote, listVoiceNotes, MAX_VOICE_NOTE_MS, saveVoiceNote } from '../src/diary/voiceNotes.js'
import { clearProfile, createProfile, setConsent } from '../src/profiles/profileStore.js'
import { readClinicReport } from '../src/sharing/clinicStore.js'
import { readResearchCsv } from '../src/sharing/researchStore.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
})

const recording = (text = 'synthetic audio', type = 'audio/webm;codecs=opus') => new Blob([text], { type })

async function countRows() {
  return runTransaction(['voiceNotes'], 'readonly', tx => requestResult(tx.objectStore('voiceNotes').count()))
}

test('a note for today is stored on the device, played back as audio and can be deleted', async () => {
  const { activePersonId: id } = await createProfile()
  await setConsent(id, 'diary', true)
  const today = madridCalendarDay(Date.now())
  const saved = await saveVoiceNote(id, today, recording('com em trobo'), 12_400)
  assert.equal(saved.durationMs, 12_400)
  const [note] = await listVoiceNotes(id, today)
  assert.equal(note.recordedAt, saved.recordedAt)
  assert.equal(note.type, 'audio/webm;codecs=opus')
  assert.equal(await note.audio.text(), 'com em trobo')
  await deleteVoiceNote(id, today, note.recordedAt)
  assert.deepEqual(await listVoiceNotes(id, today), [])
})

test('only today, real audio, at most two minutes and with diary permission', async () => {
  const { activePersonId: id } = await createProfile()
  const today = madridCalendarDay(Date.now())
  await assert.rejects(saveVoiceNote(id, today, recording(), 5000), { name: 'NotAllowedError' })
  await setConsent(id, 'diary', true)
  await assert.rejects(saveVoiceNote(id, shiftDay(today, -1), recording(), 5000), { name: 'DayChangedError' })
  assert.throws(() => saveVoiceNote(id, today, recording('x', 'text/plain'), 5000), TypeError)
  assert.throws(() => saveVoiceNote(id, today, recording('', 'audio/webm'), 5000), RangeError)
  assert.throws(() => saveVoiceNote(id, today, recording(), MAX_VOICE_NOTE_MS + 5000), RangeError)
  await saveVoiceNote(id, today, recording(), 5000)
  await setConsent(id, 'diary', false)
  await assert.rejects(listVoiceNotes(id, today), { name: 'NotAllowedError' })
})

test('the clinic summary lists the days with notes, never the audio, and research ignores them', async () => {
  const { activePersonId: id } = await loadDemo('laia')
  await setConsent(id, 'diary', true)
  const first = await saveVoiceNote(id, DEMO_DAY, recording('one'), 3000)
  const second = await saveVoiceNote(id, DEMO_DAY, recording('two'), 4000)
  assert.ok(first.recordedAt < second.recordedAt)
  assert.deepEqual((await listVoiceNotes(id, DEMO_DAY)).map(note => note.durationMs), [3000, 4000])

  const report = await readClinicReport(id, DEMO_DAY, 7, { diary: true })
  assert.deepEqual(report.voiceNoteDays, [DEMO_DAY])
  assert.ok(!JSON.stringify(report).includes('audio'))
  assert.equal((await readClinicReport(id, DEMO_DAY, 7, { diary: false })).voiceNoteDays, null)
  assert.deepEqual((await readClinicReport(id, shiftDay(DEMO_DAY, -1), 7, { diary: true })).voiceNoteDays, [])

  await setConsent(id, 'research', true)
  assert.equal((await readResearchCsv(id)).csv.split('\r\n')[0].split(',').length, 6)
})

test('resetting the demonstration or deleting the profile removes its recordings', async () => {
  const { activePersonId: id } = await loadDemo('laia')
  await setConsent(id, 'diary', true)
  await saveVoiceNote(id, DEMO_DAY, recording(), 3000)
  await resetDemo(id)
  assert.equal(await countRows(), 0)
  await assert.rejects(saveVoiceNote(id, DEMO_DAY, recording(), 3000, 0), { name: 'ConflictError' })
  await saveVoiceNote(id, DEMO_DAY, recording(), 3000, 1)
  await clearProfile(id)
  assert.equal(await countRows(), 0)
})
