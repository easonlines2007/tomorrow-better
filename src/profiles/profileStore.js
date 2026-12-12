import { readProtected, writeProtected } from '../storageCrypto.js'
import { madridCalendarDay } from '../calendar.js'
import { CONSENT_PURPOSES, CONSENT_VERSION, initialPermissions, isConsentGranted, latestDecision } from '../consent/permissions.js'
import { removePersonRows, requestResult, runTransaction, selectionKey } from '../database.js'
import { initializeDemoDiary } from '../demo/seedDiary.js'

function nextProfileName(profiles) {
  const usedNames = new Set(profiles.map(profile => profile.name))
  for (let sequence = profiles.length + 1; ; sequence++) {
    let letters = ''
    for (let value = sequence; value > 0; value = Math.floor((value - 1) / 26)) {
      letters = String.fromCharCode(65 + (value - 1) % 26) + letters
    }
    const name = `Perfil ${letters}`
    if (!usedNames.has(name)) return name
  }
}

export function transactProfiles(updateProfiles, extraStores = []) {
  return runTransaction(['profiles', 'settings', ...extraStores], 'readwrite', async transaction => {
    const profileStore = transaction.objectStore('profiles')
    const settings = transaction.objectStore('settings')
    const [profiles, savedSelection] = await Promise.all([
      readProtected(profileStore.getAll()), requestResult(settings.get(selectionKey)),
    ])
    const savedId = savedSelection ?? null
    const requestedId = updateProfiles ? await updateProfiles(profiles, profileStore, savedId) : savedId
    profiles.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name))
    const active = profiles.find(profile => profile.personId === requestedId) ?? profiles[0]
    const activePersonId = active?.personId ?? null
    if (activePersonId !== savedId) {
      if (active) settings.put(activePersonId, selectionKey)
      else settings.delete(selectionKey)
    }
    return { profiles, activePersonId }
  })
}

export function loadProfiles() {
  return transactProfiles()
}

export function newProfile(name) {
  const words = crypto.getRandomValues(new Uint32Array(4))
  const personId = Array.from(words, word => word.toString(16).padStart(8, '0')).join('')
  const createdAt = new Date().toISOString()
  return { personId, name, createdAt, createdDay: madridCalendarDay(createdAt) }
}

export function createProfile({ startDiary = false } = {}) {
  return transactProfiles(async (profiles, profileStore) => {
    const profile = newProfile(nextProfileName(profiles.filter(item => !item.demo)))
    if (startDiary) {
      profile.personal = true
      profile.consentDecisions = initialPermissions(['diary'])
    }
    await writeProtected(profileStore, [profile], 'add')
    profiles.push(profile)
    return profile.personId
  })
}

export function selectProfile(personId) {
  return transactProfiles(profiles => {
    if (!profiles.some(profile => profile.personId === personId)) {
      throw new DOMException('Profile does not exist.', 'NotFoundError')
    }
    return personId
  })
}

export function requireCurrentProfile(profiles, activePersonId, personId) {
  if (activePersonId !== personId) {
    throw new DOMException('The active profile has changed.', 'InvalidStateError')
  }
  const profile = profiles.find(profile => profile.personId === personId)
  if (!profile) throw new DOMException('Profile does not exist.', 'NotFoundError')
  return profile
}

export function setConsent(personId, purpose, enabled) {
  return transactProfiles(async (profiles, profileStore, activePersonId) => {
    const profile = requireCurrentProfile(profiles, activePersonId, personId)
    if (!CONSENT_PURPOSES.includes(purpose) || typeof enabled !== 'boolean') {
      throw new TypeError('Expected a supported consent purpose and a boolean choice.')
    }
    const previous = latestDecision(profile, purpose)
    if (previous?.version === CONSENT_VERSION && previous.enabled === enabled) return personId

    profile.consentDecisions ??= []
    profile.consentDecisions.push({
      purpose,
      enabled,
      version: CONSENT_VERSION,
      decidedAt: new Date().toISOString(),
    })
    if (purpose === 'assistant' && !enabled) {
      profileStore.transaction.objectStore('profileData').delete([personId, 'phrasebook'])
    }
    if (purpose === 'diary' && enabled) await initializeDemoDiary(profile, profileStore.transaction)
    await writeProtected(profileStore, [profile])
    return personId
  }, purpose === 'diary' && enabled ? ['diaryDays'] : ['profileData'])
}

export async function hasConsent(personId, purpose) {
  if (typeof personId !== 'string' || !CONSENT_PURPOSES.includes(purpose)) return false
  return runTransaction('profiles', 'readonly', async transaction => {
    const profile = await readProtected(transaction.objectStore('profiles').get(personId))
    return isConsentGranted(profile, purpose)
  })
}

export function clearProfile(personId) {
  return transactProfiles(async (profiles, profileStore, activePersonId) => {
    const profile = requireCurrentProfile(profiles, activePersonId, personId)
    await removePersonRows(profileStore.transaction, 'diaryDays', personId)
    await removePersonRows(profileStore.transaction, 'weatherHours', personId)
    await removePersonRows(profileStore.transaction, 'profileData', personId)
    await removePersonRows(profileStore.transaction, 'voiceNotes', personId)
    profileStore.delete(personId)
    profiles.splice(profiles.indexOf(profile), 1)
    return null
  }, ['diaryDays', 'weatherHours', 'profileData', 'voiceNotes'])
}
