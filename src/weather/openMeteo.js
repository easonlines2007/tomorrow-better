// Rounded city centres, shared by every profile that selects the same city.
export const CITIES = [
  { id: 'barcelona', name: 'Barcelona', latitude: 41.39, longitude: 2.17 },
  { id: 'girona', name: 'Girona', latitude: 41.98, longitude: 2.82 },
  { id: 'lleida', name: 'Lleida', latitude: 41.62, longitude: .62 },
  { id: 'tarragona', name: 'Tarragona', latitude: 41.12, longitude: 1.25 },
]

const variables = [
  ['temperature_2m', 'temperatureC', '°C'],
  ['relative_humidity_2m', 'relativeHumidityPct', '%'],
  ['surface_pressure', 'surfacePressureHpa', 'hPa'],
]

export function forecastHours(body, receivedAt) {
  const { hourly, hourly_units: units } = body ?? {}
  if (!Array.isArray(hourly?.time) || variables.some(([name, , unit]) => units?.[name] && units[name] !== unit)) {
    throw new DOMException('Invalid hourly weather response.', 'DataError')
  }
  const lastTime = Date.parse(receivedAt)
  const hours = []
  for (const [index, seconds] of hourly.time.entries()) {
    if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds * 1000 > lastTime) continue
    const hour = { validAt: new Date(seconds * 1000).toISOString(), availableAt: receivedAt }
    for (const [name, field] of variables) {
      const value = hourly[name]?.[index]
      hour[field] = Number.isFinite(value) ? value : null
    }
    if (variables.some(([, field]) => hour[field] !== null)) hours.push(hour)
  }
  if (!hours.length) throw new DOMException('No usable hourly weather.', 'DataError')
  return hours
}

export function isFreshWeather(snapshot, now = Date.now()) {
  if (!snapshot) return false
  const receiptAge = now - Date.parse(snapshot.availableAt)
  const hourAge = now - Date.parse(snapshot.validAt)
  return receiptAge >= 0 && receiptAge < 3_600_000 && hourAge >= 0 && hourAge < 2 * 3_600_000
}

export async function fetchCityHours(cityId, { signal, fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  const city = CITIES.find(item => item.id === cityId)
  if (!city) throw new RangeError('Unknown city.')
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.search = new URLSearchParams({
    latitude: city.latitude, longitude: city.longitude, hourly: variables.map(([name]) => name).join(','),
    timeformat: 'unixtime', past_hours: '30', forecast_hours: '1',
  }).toString()
  const controller = new AbortController()
  const cancel = () => controller.abort(signal.reason)
  signal?.throwIfAborted()
  signal?.addEventListener('abort', cancel, { once: true })
  const timer = setTimeout(() => controller.abort(new DOMException('Weather request timed out.', 'TimeoutError')), timeoutMs)
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
    })
    if (!response.ok) throw new Error('Weather service unavailable.')
    const body = await response.json()
    controller.signal.throwIfAborted()
    return forecastHours(body, new Date().toISOString())
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
