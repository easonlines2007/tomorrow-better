import { readProtected } from '../storageCrypto.js'
import { voiceNoteDays } from '../diary/voiceNotes.js'
import { shiftDay } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { runTransaction } from '../database.js'
import { summarizeHistory } from '../diary/history.js'
import { emptyLedger } from '../ledger/ledger.js'
import { financialSummary } from '../ledger/reimbursements.js'
import { activeProfile } from '../profiles/localData.js'
import { forecastInTransaction } from '../prediction/forecastTransaction.js'

export async function readClinicReport(personId, through, length, fields) {
  const firstDay = shiftDay(through, 1 - length)
  return runTransaction(['profiles', 'settings', 'diaryDays', 'profileData', 'weatherHours', 'voiceNotes'], 'readonly', async tx => {
    const profile = await activeProfile(tx, personId)
    const diaryAllowed = isConsentGranted(profile, 'diary')
    const ledgerAllowed = isConsentGranted(profile, 'ledger')
    const [diary, ledger, prediction, noteDays] = await Promise.all([
      diaryAllowed && fields.diary ? readProtected(tx.objectStore('diaryDays').getAll(
        IDBKeyRange.bound([personId, firstDay], [personId, through]),
      )) : null,
      ledgerAllowed && (fields.money || fields.care)
        ? readProtected(tx.objectStore('profileData').get([personId, 'ledger'])) : null,
      diaryAllowed && fields.prediction ? forecastInTransaction(tx, profile, through) : null,
      diaryAllowed && fields.diary ? voiceNoteDays(tx, personId, firstDay, through) : null,
    ])
    return {
      firstDay, through,
      voiceNoteDays: noteDays,
      history: diary && summarizeHistory(diary, through, length),
      prediction,
      finance: ledgerAllowed && (fields.money || fields.care) ? financialSummary(
        { ...emptyLedger, ...ledger?.data }, { from: firstDay, through },
      ) : null,
    }
  })
}
