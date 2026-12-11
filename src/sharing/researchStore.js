import { isConsentGranted } from '../consent/permissions.js'
import { requestResult, runTransaction } from '../database.js'
import { activeProfile } from '../profiles/localData.js'
import { researchCsv } from './research.js'

export function readResearchCsv(personId) {
  return runTransaction(['profiles', 'settings', 'diaryDays'], 'readonly', async tx => {
    const profile = await activeProfile(tx, personId, 'research')
    if (!profile.demo || !isConsentGranted(profile, 'diary')) {
      throw new DOMException('Approved synthetic diary required.', 'NotAllowedError')
    }
    return researchCsv(await requestResult(tx.objectStore('diaryDays').index('byPerson').getAll(personId)))
  })
}
