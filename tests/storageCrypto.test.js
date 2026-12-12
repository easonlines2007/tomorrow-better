import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { requestResult, runTransaction } from '../src/database.js'
import { readProtected, writeProtected } from '../src/storageCrypto.js'
import { loadProfiles } from '../src/profiles/profileStore.js'

test('v5 upgrade seals existing payloads and binds each ciphertext to its original key', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const request = indexedDB.open('dema-millor', 5)
  const personId = 'synthetic'
  const legacy = {
    profiles: ['personId', { personId, name: 'Sample' }],
    diaryDays: [['personId', 'localDay'], { personId, localDay: '2026-02-01', revisions: [{ answers: { fatigue: 3 } }] }],
    profileData: [['personId', 'area'], { personId, area: 'ledger', data: { amountCents: 500 } }],
    weatherHours: [['personId', 'source', 'cityId', 'validAt', 'availableAt'],
      { personId, source: 'demo', cityId: 'barcelona', validAt: '1', availableAt: '1', temperatureC: 19 }],
  }
  request.onupgradeneeded = () => {
    request.result.createObjectStore('settings')
    for (const [name, [keyPath, row]] of Object.entries(legacy)) request.result.createObjectStore(name, { keyPath }).put(row)
  }
  const db = await requestResult(request)
  db.close()
  assert.deepEqual((await loadProfiles()).profiles, [legacy.profiles[1]])
  await runTransaction(Object.keys(legacy), 'readonly', async tx => {
    assert.equal((await requestResult(tx.objectStore('localKeys').get('data'))).extractable, false)
    for (const [name, [keyPath, row]] of Object.entries(legacy)) {
      const store = tx.objectStore(name)
      const [sealed] = await requestResult(store.getAll())
      assert.deepEqual(Object.keys(sealed).sort(), [keyPath, 'iv', 'ciphertext'].flat().sort())
      assert.deepEqual(await readProtected(store.getAll()), [row])
    }
  })
  await assert.rejects(runTransaction('profiles', 'readwrite', async tx => {
    await writeProtected(tx.objectStore('profiles'), [{ personId, name: 'Changed' }])
    throw new Error('Cancel update')
  }), /Cancel update/)
  assert.deepEqual((await loadProfiles()).profiles, [legacy.profiles[1]])
  await runTransaction('profiles', 'readwrite', async tx => {
    const store = tx.objectStore('profiles')
    const row = await requestResult(store.get(personId))
    store.put({ ...row, personId: 'other' })
  })
  await assert.rejects(loadProfiles(), { name: 'OperationError' })
})

for (const encrypted of [true, false]) {
  test('v7 opens v6 ' + (encrypted ? 'encrypted diary without replacing its key' : 'voice branch and seals old recordings'), async () => {
    globalThis.indexedDB = new IDBFactory()
    globalThis.IDBKeyRange = IDBKeyRange
    const request = indexedDB.open('dema-millor', 6)
    const personId = 'synthetic'
    const profile = { personId, name: 'Sample' }
    const audio = new Blob([new Uint8Array([0, 5, 255, 0])], { type: 'audio/webm' })
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('settings')
      db.createObjectStore('diaryDays', { keyPath: ['personId', 'localDay'] })
      db.createObjectStore('profileData', { keyPath: ['personId', 'area'] })
      db.createObjectStore('weatherHours', { keyPath: ['personId', 'source', 'cityId', 'validAt', 'availableAt'] })
      const profiles = db.createObjectStore('profiles', { keyPath: 'personId' })
      if (encrypted) db.createObjectStore('localKeys').add(key, 'data')
      else {
        profiles.put(profile)
        const notes = db.createObjectStore('voiceNotes', { keyPath: ['personId', 'localDay', 'recordedAt'] })
        notes.createIndex('byPerson', 'personId')
        for (let i = 0; i < 5; i++) notes.add({
          personId, localDay: '2026-03-01', recordedAt: String(i), type: audio.type, durationMs: 1200, audio,
        })
      }
    }
    const db = await requestResult(request)
    if (encrypted) {
      const tx = db.transaction(['profiles', 'localKeys'], 'readwrite')
      await writeProtected(tx.objectStore('profiles'), [profile])
    }
    db.close()
    assert.deepEqual((await loadProfiles()).profiles, [profile])
    await runTransaction('voiceNotes', 'readonly', async tx => {
      const store = tx.objectStore('voiceNotes')
      const sealed = await requestResult(store.index('byPerson').getAll(personId))
      assert.equal(sealed.length, encrypted ? 0 : 5)
      for (const row of sealed) assert.deepEqual(Object.keys(row).sort(), ['ciphertext', 'iv', 'localDay', 'personId', 'recordedAt'])
      const notes = await readProtected(store.getAll())
      for (const row of notes) {
        assert.equal(row.audio.type, audio.type)
        assert.deepEqual(await row.audio.arrayBuffer(), await audio.arrayBuffer())
      }
    })
  })
}
