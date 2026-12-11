import { shiftDay } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { requestResult, runTransaction } from '../database.js'
import { summarizeHistory } from '../diary/history.js'
import { emptyLedger } from '../ledger/ledger.js'
import { financialSummary } from '../ledger/reimbursements.js'
import { activeProfile } from '../profiles/localData.js'
import { readBaselineInTransaction } from '../prediction/baselineStore.js'
import { estimateFatigue } from '../prediction/model.js'

export async function readClinicReport(personId, through, length, fields) {
  const firstDay = shiftDay(through, 1 - length)
  return runTransaction(['profiles', 'settings', 'diaryDays', 'profileData', 'weatherHours'], 'readonly', async tx => {
    const profile = await activeProfile(tx, personId)
    const diaryAllowed = isConsentGranted(profile, 'diary')
    const ledgerAllowed = isConsentGranted(profile, 'ledger')
    const [diary, ledger, baseline] = await Promise.all([
      diaryAllowed && fields.diary ? requestResult(tx.objectStore('diaryDays').getAll(
        IDBKeyRange.bound([personId, firstDay], [personId, through]),
      )) : null,
      ledgerAllowed && (fields.money || fields.care)
        ? requestResult(tx.objectStore('profileData').get([personId, 'ledger'])) : null,
      diaryAllowed && fields.prediction ? readBaselineInTransaction(tx, profile) : null,
    ])
    return {
      firstDay, through,
      history: diary && summarizeHistory(diary, through, length),
      prediction: baseline && estimateFatigue(baseline),
      finance: ledgerAllowed && (fields.money || fields.care) ? financialSummary(
        { ...emptyLedger, ...ledger?.data }, { from: firstDay, through },
      ) : null,
    }
  })
}
