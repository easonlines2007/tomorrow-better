import { readProtected, writeProtected } from '../storageCrypto.js'
import { madridCalendarDay, profileInstant } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { requestResult, runTransaction, selectionKey } from '../database.js'
import { forecastInTransaction } from '../prediction/forecastTransaction.js'
import { normalizeAnswers } from './answers.js'

export function withActiveDiary(personId, mode, operation, otherStores = []) {
  return runTransaction(['profiles', 'settings', 'diaryDays', ...otherStores], mode, async transaction => {
    const [activePersonId, profile] = await Promise.all([
      requestResult(transaction.objectStore('settings').get(selectionKey)),
      readProtected(transaction.objectStore('profiles').get(personId)),
    ])
    if (!profile || activePersonId !== personId) {
      throw new DOMException('The active profile has changed.', 'InvalidStateError')
    }
    if (!isConsentGranted(profile, 'diary')) {
      throw new DOMException('Diary permission is required.', 'NotAllowedError')
    }
    return operation(transaction.objectStore('diaryDays'), profile, transaction)
  })
}

export function getDiaryDay(personId, localDay) {
  return withActiveDiary(personId, 'readonly', async store => {
    return (await readProtected(store.get([personId, localDay]))) ?? null
  })
}

export function listDiaryDays(personId, firstDay, lastDay) {
  return withActiveDiary(personId, 'readonly', store => readProtected(
    store.getAll(IDBKeyRange.bound([personId, firstDay], [personId, lastDay])),
  ))
}

export function saveDiaryDay(personId, localDay, rawAnswers, expectedRevision, expectedGeneration = 0) {
  return withActiveDiary(personId, 'readwrite', async (store, profile, transaction) => {
    const existing = await readProtected(store.get([personId, localDay]))
    const savedAt = new Date().toISOString()
    if ((profile.demo?.generation ?? 0) !== expectedGeneration) {
      throw new DOMException('The demonstration was reset.', 'ConflictError')
    }
    if (madridCalendarDay(profileInstant(profile, savedAt)) !== localDay) {
      throw new DOMException('The diary day has changed.', 'DayChangedError')
    }
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      throw new TypeError('Expected a non-negative revision number.')
    }

    const answers = normalizeAnswers(rawAnswers)
    const previous = existing?.revisions.at(-1)
    const revision = previous?.revision ?? 0
    // A retry can arrive after the original commit and before the browser saw its result.
    // An explicit save of a pre-archive entry creates its first timestamped forecast.
    const needsSnapshot = answers.six && previous && !Object.hasOwn(previous, 'forecast')
    if (previous && ((expectedRevision === revision && !needsSnapshot) || expectedRevision === revision - 1)
      && JSON.stringify(answers) === JSON.stringify(previous.answers)) return existing
    if (expectedRevision !== revision) {
      throw new DOMException('A newer revision exists.', 'ConflictError')
    }
    const day = existing ?? { personId, localDay, revisions: [] }
    let availableAt = savedAt
    if (profile.demo) {
      // Simulated edits need a replay order even when the scenario date is frozen.
      availableAt = new Date(Date.parse(profile.demo.clock) + 1).toISOString()
      profile.demo.clock = availableAt
      await writeProtected(transaction.objectStore('profiles'), [profile])
    }
    day.revisions.push({ revision: revision + 1, savedAt, availableAt, answers })
    if (answers.six) await forecastInTransaction(transaction, profile, localDay, day)
    await writeProtected(store, [day])
    return day
  }, ['weatherHours'])
}
