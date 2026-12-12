import { keyStore, migrateStorage, rawResult as requestResult } from './storageCrypto.js'
export { requestResult }

// Keep the trial's resets and cross-tab notifications out of the regular notebook.
export const trialMode = new URLSearchParams(globalThis.location?.search).get('prova') === '1'
const databaseName = trialMode ? 'dema-millor-prova' : 'dema-millor'
export const profileChannel = databaseName + '-profiles'
const databaseVersion = 7
export const selectionKey = 'activePersonId'

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion)
    let blocked = false

    request.onblocked = () => {
      blocked = true
      reject(new DOMException('Close the older tab before retrying.', 'BlockedError'))
    }
    request.onupgradeneeded = ({ oldVersion }) => {
      if (blocked) {
        request.transaction.abort()
        return
      }
      if (oldVersion < 1) request.result.createObjectStore('profiles', { keyPath: 'personId' })
      if (oldVersion < 2) request.result.createObjectStore('settings')
      if (oldVersion < 3) {
        const days = request.result.createObjectStore('diaryDays', { keyPath: ['personId', 'localDay'] })
        days.createIndex('byPerson', 'personId')
      }
      if (oldVersion < 4) {
        const weather = request.result.createObjectStore('weatherHours', {
          keyPath: ['personId', 'source', 'cityId', 'validAt', 'availableAt'],
        })
        weather.createIndex('byPerson', 'personId')
      }
      if (oldVersion < 5) {
        const data = request.result.createObjectStore('profileData', { keyPath: ['personId', 'area'] })
        data.createIndex('byPerson', 'personId')
      }
      // Both v6 variants exist. Never replace the key of an encrypted diary.
      if (!request.result.objectStoreNames.contains('voiceNotes')) {
        const notes = request.result.createObjectStore('voiceNotes', { keyPath: ['personId', 'localDay', 'recordedAt'] })
        notes.createIndex('byPerson', 'personId')
      }
      if (request.result.objectStoreNames.contains(keyStore)) return
      request.result.createObjectStore(keyStore)
      migrateStorage(request.transaction).catch(() => {
        try { request.transaction.abort() } catch {}
      })
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const database = request.result
      database.onversionchange = () => database.close()
      if (blocked) database.close()
      else resolve(database)
    }
  })
}

export async function removePersonRows(transaction, storeName, personId) {
  const store = transaction.objectStore(storeName)
  const keys = await requestResult(store.index('byPerson').getAllKeys(personId))
  for (const key of keys) store.delete(key)
}

// The callback only awaits requests belonging to this transaction.
export async function runTransaction(storeNames, mode, operation) {
  const database = await openDatabase()
  try {
    const transaction = database.transaction([...new Set([storeNames, keyStore].flat())], mode)
    const committed = new Promise((resolve, reject) => {
      transaction.oncomplete = resolve
      transaction.onabort = () => reject(transaction.error ?? new DOMException('Transaction aborted.', 'AbortError'))
    })
    try {
      const [result] = await Promise.all([Promise.resolve().then(() => operation(transaction)), committed])
      return result
    } catch (error) {
      // A failing request may already have aborted the transaction.
      try { transaction.abort() } catch {}
      throw error
    }
  } finally {
    database.close()
  }
}
