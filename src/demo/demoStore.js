import { readProtected, writeProtected } from '../storageCrypto.js'
import { CONSENT_PURPOSES, initialPermissions, isConsentGranted } from '../consent/permissions.js'
import { newProfile, requireCurrentProfile, setConsent, transactProfiles } from '../profiles/profileStore.js'
import { removePersonRows, trialMode } from '../database.js'
import { madridCalendarDay } from '../calendar.js'
import { DEMO_DAY, DEMO_TIME, getScenario } from './scenarios.js'
import { seedPresentationLedger } from './presentation.js'
import { forecastInTransaction } from '../prediction/forecastTransaction.js'
import { initializeDemoDiary } from './seedDiary.js'

async function preparePresentation(profile, tx) {
  await seedPresentationLedger(profile, tx)
  if (!isConsentGranted(profile, 'diary')) return
  const days = tx.objectStore('diaryDays')
  const today = await readProtected(days.get([profile.personId, DEMO_DAY]))
  await forecastInTransaction(tx, profile, DEMO_DAY, today)
  await writeProtected(days, [today])
}

export function openPresentation() {
  return transactProfiles(async (profiles, store) => {
    const existing = profiles.find(row => row.demo?.presentation)
    if (existing) return existing.personId
    const scenario = getScenario('marc')
    const profile = newProfile(scenario.name)
    profile.demo = { scenarioId: scenario.id, seed: scenario.seed, version: 2, presentation: true,
      clock: DEMO_TIME, generation: 0, diaryInitialized: false }
    profile.weatherCityId = 'demo'
    profile.consentDecisions = initialPermissions(['diary', 'ledger', 'weather'])
    await initializeDemoDiary(profile, store.transaction)
    await preparePresentation(profile, store.transaction)
    await writeProtected(store, [profile], 'add')
    profiles.push(profile)
    return profile.personId
  }, ['diaryDays', 'weatherHours', 'profileData'])
}

export function loadDemo(scenarioId) {
  const scenario = getScenario(scenarioId)
  return transactProfiles(async (profiles, store) => {
    const existing = profiles.find(profile => profile.demo?.scenarioId === scenarioId && !profile.demo.presentation)
    if (existing) return existing.personId
    const profile = newProfile(scenario.name)
    profile.demo = { scenarioId, seed: scenario.seed, version: 1, clock: DEMO_TIME, generation: 0, diaryInitialized: false }
    await writeProtected(store, [profile], 'add')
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
    if (profile.demo.presentation) profile.weatherCityId = 'demo'
    if (isConsentGranted(profile, 'diary')) await initializeDemoDiary(profile, store.transaction)
    if (profile.demo.presentation) await preparePresentation(profile, store.transaction)
    await writeProtected(store, [profile])
    return personId
  }, ['diaryDays', 'weatherHours', 'profileData', 'voiceNotes'])
}

// A single simulated day lets the user compare a frozen forecast without changing the device clock.
export function advanceDemoDay(personId) {
  return transactProfiles(async (profiles, store, activeId) => {
    const profile = requireCurrentProfile(profiles, activeId, personId)
    if (trialMode || (profile.demo?.scenarioId !== 'nora' && !profile.demo?.presentation) || !isConsentGranted(profile, 'diary')
      || madridCalendarDay(profile.demo.clock) !== DEMO_DAY) throw new DOMException('Unavailable.', 'InvalidStateError')
    profile.demo.clock = new Date(Date.parse(DEMO_TIME) + 86400000).toISOString()
    profile.demo.weatherInitialized = false
    await writeProtected(store, [profile])
    return personId
  })
}

export async function prepareCheckInTrial() {
  if (!trialMode) throw new DOMException('Open the trial notebook first.', 'NotAllowedError')
  const { activePersonId, profiles } = await loadDemo('marc')
  const profile = profiles.find(item => item.personId === activePersonId)
  for (const purpose of CONSENT_PURPOSES) {
    const enabled = purpose === 'diary'
    if (isConsentGranted(profile, purpose) !== enabled) await setConsent(activePersonId, purpose, enabled)
  }
  // Reset last so concurrent trials get different generations, even on first use.
  return resetDemo(activePersonId)
}
