import { profileInstant } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { requestResult, runTransaction, selectionKey } from '../database.js'
import { generateDemoWeather } from '../demo/scenarios.js'
import { summarizeWeather, weatherSeries, WEATHER_LOOKBACK_MS } from './snapshot.js'
import { CITIES, fetchCityHours } from './openMeteo.js'
import { requireCurrentProfile, transactProfiles } from '../profiles/profileStore.js'

const weatherStores = ['profiles', 'settings', 'weatherHours']

function demoHours(personId) {
  return generateDemoWeather().map(hour => ({ personId, source: 'demo', cityId: 'barcelona', ...hour }))
}

export function readWeatherSeries(transaction, profile, cutoffAt) {
  if (!isConsentGranted(profile, 'weather')) return []
  if (profile.demo) return demoHours(profile.personId)
  const series = weatherSeries(profile)
  if (!series[2]) return []
  return requestResult(transaction.objectStore('weatherHours').getAll(
    IDBKeyRange.bound(series, [...series, cutoffAt, []]),
  ))
}

export function selectWeatherCity(personId, cityId) {
  return transactProfiles((profiles, store, activeId) => {
    const profile = requireCurrentProfile(profiles, activeId, personId)
    if (profile.demo || !isConsentGranted(profile, 'weather')) {
      throw new DOMException('Live city weather is disabled.', 'NotAllowedError')
    }
    if (cityId !== null && !CITIES.some(city => city.id === cityId)) throw new RangeError('Unknown city.')
    if (cityId !== (profile.weatherCityId ?? null)) {
      profile.weatherCityId = cityId
      profile.weatherCityRevision = (profile.weatherCityRevision ?? 0) + 1
      store.put(profile)
    }
    return personId
  })
}

async function authorizedProfile(transaction, personId) {
  const [selected, profile] = await Promise.all([
    requestResult(transaction.objectStore('settings').get(selectionKey)),
    requestResult(transaction.objectStore('profiles').get(personId)),
  ])
  return selected === personId && isConsentGranted(profile, 'weather') ? profile : null
}

function latestUsableHour(store, prefix, cutoff) {
  const range = IDBKeyRange.bound(prefix, [...prefix, cutoff, []])
  return new Promise((resolve, reject) => {
    const request = store.openCursor(range, 'prev')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor || cursor.value.availableAt <= cutoff) resolve(cursor?.value)
      else cursor.continue()
    }
  })
}

export function readWeatherAt(personId, cutoff) {
  return runTransaction(weatherStores, 'readwrite', async tx => {
    const profile = await authorizedProfile(tx, personId)
    if (!profile) return null
    const prefix = weatherSeries(profile)
    if (!prefix[2]) return null
    const store = tx.objectStore('weatherHours')
    if (profile.demo && !profile.demo.weatherInitialized) {
      for (const hour of demoHours(personId)) store.put(hour)
      profile.demo.weatherInitialized = true
      tx.objectStore('profiles').put(profile)
    }
    const at = cutoff === undefined ? profileInstant(profile) : new Date(cutoff).toISOString()
    const last = await latestUsableHour(store, prefix, at)
    if (!last) return null
    const start = new Date(Date.parse(last.validAt) - WEATHER_LOOKBACK_MS).toISOString()
    const range = IDBKeyRange.bound([...prefix, start], [...prefix, last.validAt, []])
    return summarizeWeather(await requestResult(store.getAll(range)), at)
  })
}

export function weatherConsentRevision(profile) {
  return profile?.consentDecisions?.filter(decision => decision.purpose === 'weather').length ?? 0
}

// A revoke/regrant or a city round trip invalidates the original HTTP request,
// even if the device clock did not advance between those actions.
function requestVersion(profile, cityId) {
  if (!profile || profile.demo || !cityId || profile.weatherCityId !== cityId) return null
  return `${weatherConsentRevision(profile)}/${profile.weatherCityRevision}`
}

export async function updateCityWeather(personId, cityId, options = {}) {
  const version = await runTransaction(['profiles', 'settings'], 'readonly', async tx =>
    requestVersion(await authorizedProfile(tx, personId), cityId))
  if (version === null) return false
  const hours = await fetchCityHours(cityId, options)
  return runTransaction(weatherStores, 'readwrite', async tx => {
    const current = await authorizedProfile(tx, personId)
    if (options.signal?.aborted || requestVersion(current, cityId) !== version) return false
    const store = tx.objectStore('weatherHours')
    for (const hour of hours) store.put({ ...hour, personId, cityId, source: 'open-meteo' })
    return true
  })
}
