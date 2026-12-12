import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import { CONSENT_VERSION, isConsentGranted, latestDecision } from '../src/consent/permissions.js'
import { clearProfile, createProfile, hasConsent, loadProfiles, selectProfile, setConsent } from '../src/profiles/profileStore.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

test('profiles without decisions, outdated terms and unsupported purposes grant no access', () => {
  const legacy = { personId: 'legacy-a', name: 'Perfil A', createdAt: '2026-07-01T12:00:00.000Z', createdDay: '2026-07-01' }
  for (const purpose of ['diary', 'ledger', 'weather', 'research', 'assistant']) {
    assert.equal(latestDecision(legacy, purpose), null)
    assert.equal(isConsentGranted(legacy, purpose), false)
  }
  const decision = { purpose: 'research', enabled: true, version: CONSENT_VERSION - 1, decidedAt: legacy.createdAt }
  assert.equal(isConsentGranted({ consentDecisions: [decision] }, 'research'), false)
  const unknown = { ...decision, purpose: 'unknown', version: CONSENT_VERSION }
  assert.equal(isConsentGranted({ consentDecisions: [unknown] }, 'unknown'), false)
})

test('diary-only consent persists, retrying is idempotent and revocation retains both decisions', async () => {
  const { activePersonId: personId } = await createProfile()
  await setConsent(personId, 'diary', true)
  const granted = await loadProfiles()
  const decision = latestDecision(granted.profiles[0], 'diary')
  assert.equal(decision.enabled, true)
  assert.equal(decision.version, CONSENT_VERSION)
  assert.equal(new Date(decision.decidedAt).toISOString(), decision.decidedAt)
  assert.equal(await hasConsent(personId, 'diary'), true)
  for (const purpose of ['ledger', 'weather', 'research', 'assistant']) assert.equal(await hasConsent(personId, purpose), false)
  assert.deepEqual(await setConsent(personId, 'diary', true), granted)

  await setConsent(personId, 'diary', false)
  const [profile] = (await loadProfiles()).profiles
  assert.equal(await hasConsent(personId, 'diary'), false)
  const revoked = latestDecision(profile, 'diary')
  assert.equal(revoked.enabled, false)
  assert.equal(revoked.version, CONSENT_VERSION)
  assert.equal(new Date(revoked.decidedAt).toISOString(), revoked.decidedAt)
  assert.deepEqual(profile.consentDecisions, [decision, revoked])
})

test('concurrent changes to different purposes are preserved and invalid input rolls back', async () => {
  const { activePersonId: personId } = await createProfile()
  const purposes = ['diary', 'ledger', 'weather', 'research', 'assistant']
  await Promise.all(purposes.map(purpose => setConsent(personId, purpose, true)))
  const saved = await setConsent(personId, 'weather', false)
  for (const purpose of purposes) assert.equal(await hasConsent(personId, purpose), purpose !== 'weather')
  await assert.rejects(setConsent(personId, 'unknown', true), TypeError)
  await assert.rejects(setConsent(personId, 'diary', 'false'), TypeError)
  assert.deepEqual(await loadProfiles(), saved)
})

test('stale tabs cannot write or erase; clearing a confirmed profile preserves the other one', async () => {
  const { activePersonId: personA } = await createProfile()
  await setConsent(personA, 'diary', true)
  const { activePersonId: personB } = await createProfile()
  const before = await setConsent(personB, 'ledger', true)
  await assert.rejects(setConsent(personA, 'diary', false), { name: 'InvalidStateError' })
  await assert.rejects(clearProfile(personA), { name: 'InvalidStateError' })
  assert.deepEqual(await loadProfiles(), before)

  await selectProfile(personA)
  await clearProfile(personA)
  const remaining = before.profiles.find(profile => profile.personId === personB)
  assert.deepEqual(await loadProfiles(), { profiles: [remaining], activePersonId: personB })
  assert.equal(await hasConsent(personA, 'diary'), false)
  assert.equal(await hasConsent(personB, 'ledger'), true)
  await clearProfile(personB)
  assert.deepEqual(await loadProfiles(), { profiles: [], activePersonId: null })
  assert.equal(await hasConsent(personB, 'ledger'), false)
})
