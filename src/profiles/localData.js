import { readProtected, writeProtected } from '../storageCrypto.js'
import { isConsentGranted } from '../consent/permissions.js'
import { requestResult, runTransaction, selectionKey } from '../database.js'

export async function activeProfile(transaction, personId, purpose) {
  const [selected, profile] = await Promise.all([
    requestResult(transaction.objectStore('settings').get(selectionKey)),
    readProtected(transaction.objectStore('profiles').get(personId)),
  ])
  if (!profile || selected !== personId) throw new DOMException('The active profile has changed.', 'InvalidStateError')
  if (purpose && !isConsentGranted(profile, purpose)) throw new DOMException('Permission is required.', 'NotAllowedError')
  return profile
}

export function withLocalData(personId, area, purpose, change) {
  return runTransaction(['profiles', 'settings', 'profileData'], change ? 'readwrite' : 'readonly', async tx => {
    const profile = await activeProfile(tx, personId, purpose)
    const store = tx.objectStore('profileData')
    const row = await readProtected(store.get([personId, area]))
    if (!change) return row?.data ?? null
    const data = change(row?.data ?? null, profile)
    if (data === null) await requestResult(store.delete([personId, area]))
    else await writeProtected(store, [{ personId, area, data }])
    return data
  })
}
