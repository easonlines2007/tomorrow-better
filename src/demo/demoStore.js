import { CONSENT_PURPOSES, isConsentGranted } from '../consent/permissions.js'
import { newProfile, requireCurrentProfile, setConsent, transactProfiles } from '../profiles/profileStore.js'
import { removePersonRows, trialMode } from '../database.js'
import { DEMO_TIME, getScenario } from './scenarios.js'
import { initializeDemoDiary } from './seedDiary.js'

export function loadDemo(scenarioId) {
  const scenario = getScenario(scenarioId)
  return transactProfiles((profiles, store) => {
    const existing = profiles.find(profile => profile.demo?.scenarioId === scenarioId)
    if (existing) return existing.personId
    const profile = newProfile(scenario.name)
    profile.demo = { scenarioId, seed: scenario.seed, version: 1, clock: DEMO_TIME, generation: 0, diaryInitialized: false }
    store.add(profile)
    profiles.push(profile)
    return profile.personId
  })
}

export function resetDemo(personId) {
  return transactProfiles(async (profiles, store, activeId) => {
    const profile = requireCurrentProfile(profiles, activeId, personId)
    if (!profile.demo) throw new TypeError('Expected a demonstration profile.')
    await removePersonRows(store.transaction, 'diaryDays', personId)
    await removePersonRows(store.transaction, 'weatherHours', personId)
    await removePersonRows(store.transaction, 'profileData', personId)
    await removePersonRows(store.transaction, 'voiceNotes', personId)
    profile.demo.clock = DEMO_TIME
    profile.demo.generation++
    profile.demo.diaryInitialized = false
    profile.demo.weatherInitialized = false
    if (isConsentGranted(profile, 'diary')) initializeDemoDiary(profile, store.transaction)
    store.put(profile)
    return personId
  }, ['diaryDays', 'weatherHours', 'profileData', 'voiceNotes'])
}

export async function prepareCheckInTrial() {
  if (!trialMode) throw new DOMException('Open the trial notebook first.', 'NotAllowedError')
  const { activePersonId, profiles } = await loadDemo('laia')
  const profile = profiles.find(item => item.personId === activePersonId)
  for (const purpose of CONSENT_PURPOSES) {
    const enabled = purpose === 'diary'
    if (isConsentGranted(profile, purpose) !== enabled) await setConsent(activePersonId, purpose, enabled)
  }
  // Reset last so concurrent trials get different generations, even on first use.
  return resetDemo(activePersonId)
}
