// Keep just the IndexedDB index fields visible. Authenticate the store and key
// so a ciphertext copied to a different profile or date cannot be opened.
export const keyStore = 'localKeys'
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const bytes = value => encoder.encode(JSON.stringify(value))

function identity(store, row) {
  const fields = [store.keyPath].flat()
  return Object.fromEntries(fields.map(field => [field, row[field]]))
}

// Prefix the recording with its metadata length, then seal both as one unit.
function encodeNote({ audio, ...metadata }) {
  const header = bytes(metadata)
  const length = new DataView(new ArrayBuffer(4))
  length.setUint32(0, header.length)
  return new Blob([length, header, audio]).arrayBuffer()
}

function decodeNote(data) {
  const start = 4 + new DataView(data).getUint32(0)
  const metadata = JSON.parse(decoder.decode(data.slice(4, start)))
  return { ...metadata, audio: new Blob([data.slice(start)], { type: metadata.type }) }
}

async function seal(store, row, key) {
  const index = identity(store, row)
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const additionalData = bytes([store.name, index])
  const payload = store.name === 'voiceNotes' ? await encodeNote(row) : bytes(row)
  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, payload)
  return { ...index, iv, ciphertext }
}

async function open(store, row, key) {
  if (!row?.ciphertext) throw new DOMException('Invalid sealed record.', 'DataError')
  const additionalData = bytes([store.name, identity(store, row)])
  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: row.iv, additionalData }, key, row.ciphertext)
  return store.name === 'voiceNotes' ? decodeNote(data) : JSON.parse(decoder.decode(data))
}

export function rawResult(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// WebCrypto completes outside the IDB event loop. Keep a request pending and
// resume in an IDB success event, where the transaction is active again.
function duringTransaction(tx, work) {
  const keys = tx.objectStore(keyStore)
  return new Promise((resolve, reject) => {
    let finish
    work.then(value => { finish = () => resolve(value) }, error => { finish = () => reject(error) })
    function next() {
      if (finish) return finish()
      const ping = keys.count('pending')
      ping.onsuccess = next
      ping.onerror = () => reject(ping.error)
    }
    next()
  })
}

export async function readProtected(request) {
  const store = request.source.objectStore ?? request.source
  const tx = store.transaction
  const [data, key] = await Promise.all([rawResult(request), rawResult(tx.objectStore(keyStore).get('data'))])
  if (data === undefined) return undefined
  if (!Array.isArray(data)) return duringTransaction(tx, open(store, data, key))
  const rows = []
  for (let i = 0; i < data.length; i += 128) {
    const batch = data.slice(i, i + 128).map(row => open(store, row, key))
    rows.push(...await duringTransaction(tx, Promise.all(batch)))
  }
  return rows
}

export async function writeProtected(store, rows, method = 'put') {
  const tx = store.transaction
  const key = await rawResult(tx.objectStore(keyStore).get('data'))
  for (let i = 0; i < rows.length; i += 128) {
    const sealed = await duringTransaction(tx, Promise.all(rows.slice(i, i + 128).map(row => seal(store, row, key))))
    await Promise.all(sealed.map(row => rawResult(store[method](row))))
  }
}

// All upgrades, including creation of the non-exportable key, commit together.
export async function migrateStorage(tx) {
  const key = await duringTransaction(tx, crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  ))
  await rawResult(tx.objectStore(keyStore).add(key, 'data'))
  for (const name of ['profiles', 'diaryDays', 'profileData', 'weatherHours', 'voiceNotes']) {
    const store = tx.objectStore(name)
    const batchSize = name === 'voiceNotes' ? 2 : 128
    let range
    while (true) {
      const rows = await rawResult(store.getAll(range, batchSize))
      if (!rows.length) break
      await writeProtected(store, rows)
      if (rows.length < batchSize) break
      const last = rows.at(-1)
      range = IDBKeyRange.lowerBound(Array.isArray(store.keyPath)
        ? store.keyPath.map(field => last[field]) : last[store.keyPath], true)
    }
  }
}
