import { readProtected } from '../storageCrypto.js'
import { isConsentGranted } from '../consent/permissions.js'
import { runTransaction } from '../database.js'
import { activeProfile } from '../profiles/localData.js'
import { researchCsv } from './research.js'

export function readResearchCsv(personId, { extended = false, weather = false } = {}) {
  return runTransaction(['profiles', 'settings', 'diaryDays'], 'readonly', async tx => {
    const profile = await activeProfile(tx, personId, 'research')
    if (!profile.demo || !isConsentGranted(profile, 'diary')) {
      throw new DOMException('Approved synthetic diary required.', 'NotAllowedError')
    }
    if (weather && (!extended || !isConsentGranted(profile, 'weather'))) {
      throw new DOMException('Weather permission required.', 'NotAllowedError')
    }
    const records = await readProtected(tx.objectStore('diaryDays').index('byPerson').getAll(personId))
    return researchCsv(records, { extended, weather })
  })
}
