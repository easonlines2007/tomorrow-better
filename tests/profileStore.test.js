import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { IDBFactory } from 'fake-indexeddb'
import { createProfile, loadProfiles, selectProfile } from '../src/profiles/profileStore.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
})

function requestResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

test('upgrading v1 keeps both profiles and remembers the selection on reopening', async () => {
  const first = {
    personId: 'legacy-z', name: 'Perfil A',
    createdAt: '2026-03-28T23:15:00.000Z', createdDay: '2026-03-29',
  }
  const second = {
    personId: 'legacy-a', name: 'Perfil B',
    createdAt: '2026-03-29T22:15:00.000Z', createdDay: '2026-03-30',
  }
  const oldDatabase = indexedDB.open('dema-millor', 1)
  oldDatabase.onupgradeneeded = () => {
    const profiles = oldDatabase.result.createObjectStore('profiles', { keyPath: 'personId' })
    profiles.add(second)
    profiles.add(first)
  }
  const v1 = await requestResult(oldDatabase)
  v1.close()

  assert.deepEqual(await loadProfiles(), { profiles: [first, second], activePersonId: first.personId })
  const upgraded = await requestResult(indexedDB.open('dema-millor'))
  assert.equal(upgraded.version, 6)
  assert.ok(upgraded.objectStoreNames.contains('voiceNotes'))
  const settings = upgraded.transaction('settings').objectStore('settings')
  assert.equal(await requestResult(settings.get('activePersonId')), first.personId)
  upgraded.close()

  await selectProfile(second.personId)
  assert.deepEqual(await loadProfiles(), { profiles: [first, second], activePersonId: second.personId })
})

test('concurrent creates allocate distinct profiles and aliases through AA and AB', async () => {
  const snapshots = await Promise.all(Array.from({ length: 28 }, () => createProfile()))
  const { profiles, activePersonId } = await loadProfiles()
  const names = new Set(profiles.map(profile => profile.name))
  assert.equal(profiles.length, 28)
  assert.equal(new Set(profiles.map(profile => profile.personId)).size, 28)
  assert.equal(names.size, 28)
  for (const suffix of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').concat('AA', 'AB')) {
    assert.ok(names.has(`Perfil ${suffix}`))
  }
  assert.equal(new Set(snapshots.map(snapshot => snapshot.activePersonId)).size, 28)
  assert.equal(activePersonId, profiles.find(profile => profile.name === 'Perfil AB').personId)
})

test('selecting a missing profile preserves the previous selection and records', async () => {
  assert.deepEqual(await loadProfiles(), { profiles: [], activePersonId: null })
  await createProfile()
  const previous = await createProfile()
  await assert.rejects(selectProfile('missing'), { name: 'NotFoundError' })
  assert.deepEqual(await loadProfiles(), previous)
})
