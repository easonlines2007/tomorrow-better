import { madridCalendarDay, profileInstant } from '../calendar.js'
import { readProtected, writeProtected } from '../storageCrypto.js'
import { requestResult } from '../database.js'
import { withActiveDiary } from './diaryStore.js'

// Two minutes keeps a spoken update short enough to replay at a visit and
// small enough (about 1 MB with Opus) for phone storage.
export const MAX_VOICE_NOTE_MS = 120_000
export const MAX_VOICE_NOTE_BYTES = 4 * 1024 * 1024

export function checkVoiceNote(audio, durationMs) {
  if (!(audio instanceof Blob) || !/^audio\//.test(audio.type)) throw new TypeError('Expected an audio recording.')
  if (audio.size === 0 || audio.size > MAX_VOICE_NOTE_BYTES) throw new RangeError('The recording is empty or too large.')
  if (!Number.isFinite(durationMs) || durationMs <= 0 || durationMs > MAX_VOICE_NOTE_MS + 1000) {
    throw new RangeError('The recording is empty or too long.')
  }
}

const dayRange = (personId, firstDay, lastDay = firstDay) =>
  IDBKeyRange.bound([personId, firstDay], [personId, lastDay, []])

// Voice notes are part of the health diary: they follow its permission and
// can only be added to the current day, like the written check-in.
export function saveVoiceNote(personId, localDay, audio, durationMs, expectedGeneration = 0) {
  checkVoiceNote(audio, durationMs)
  return withActiveDiary(personId, 'readwrite', async (diary, profile, transaction) => {
    if ((profile.demo?.generation ?? 0) !== expectedGeneration) {
      throw new DOMException('The demonstration was reset.', 'ConflictError')
    }
    const now = new Date().toISOString()
    if (madridCalendarDay(profileInstant(profile, now)) !== localDay) {
      throw new DOMException('The diary day has changed.', 'DayChangedError')
    }
    const store = transaction.objectStore('voiceNotes')
    let recordedAt = now
    if (profile.demo) {
      // The demonstration clock is frozen, so step it to keep notes ordered.
      recordedAt = new Date(Date.parse(profile.demo.clock) + 1).toISOString()
      profile.demo.clock = recordedAt
      await writeProtected(transaction.objectStore('profiles'), [profile])
    }
    while (await requestResult(store.getKey([personId, localDay, recordedAt]))) {
      recordedAt = new Date(Date.parse(recordedAt) + 1).toISOString()
    }
    const note = { personId, localDay, recordedAt, durationMs: Math.round(durationMs), type: audio.type, audio }
    await writeProtected(store, [note], 'add')
    return note
  }, ['voiceNotes'])
}

export function listVoiceNotes(personId, localDay) {
  return withActiveDiary(personId, 'readonly', (diary, profile, transaction) =>
    readProtected(transaction.objectStore('voiceNotes').getAll(dayRange(personId, localDay))), ['voiceNotes'])
}

export function deleteVoiceNote(personId, localDay, recordedAt) {
  return withActiveDiary(personId, 'readwrite', (diary, profile, transaction) =>
    requestResult(transaction.objectStore('voiceNotes').delete([personId, localDay, recordedAt])), ['voiceNotes'])
}

// For the clinic summary: which days have a note, never the audio itself.
export async function voiceNoteDays(transaction, personId, firstDay, lastDay) {
  const keys = await requestResult(transaction.objectStore('voiceNotes').getAllKeys(dayRange(personId, firstDay, lastDay)))
  return [...new Set(keys.map(([, localDay]) => localDay))]
}

export function listVoiceNoteDays(personId, firstDay, lastDay) {
  return withActiveDiary(personId, 'readonly', (_diary, _profile, tx) =>
    voiceNoteDays(tx, personId, firstDay, lastDay), ['voiceNotes'])
}
