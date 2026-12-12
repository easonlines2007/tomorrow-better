import { summarizeWeather } from './snapshot.js'
import { shiftDay } from '../calendar.js'

// Rounded city centres, shared by every profile that selects the same city.
export const CITIES = [
  { id: 'barcelona', name: 'Barcelona', latitude: 41.39, longitude: 2.17 },
  { id: 'girona', name: 'Girona', latitude: 41.98, longitude: 2.82 },
  { id: 'lleida', name: 'Lleida', latitude: 41.62, longitude: .62 },
  { id: 'tarragona', name: 'Tarragona', latitude: 41.12, longitude: 1.25 },
  { id: 'madrid', name: 'Madrid', latitude: 40.42, longitude: -3.70 },
  { id: 'lisbon', name: 'Lisboa', latitude: 38.72, longitude: -9.14, timeZone: 'Europe/Lisbon' },
  { id: 'paris', name: 'Paris', latitude: 48.86, longitude: 2.35 },
  { id: 'berlin', name: 'Berlin', latitude: 52.52, longitude: 13.40 },
  { id: 'rome', name: 'Roma', latitude: 41.90, longitude: 12.50 },
  { id: 'london', name: 'London', latitude: 51.51, longitude: -0.13, timeZone: 'Europe/London' },
]

const variables = [
  ['temperature_2m', 'temperatureC', '°C'],
  ['relative_humidity_2m', 'relativeHumidityPct', '%'],
  ['surface_pressure', 'surfacePressureHpa', 'hPa'],
]

export function forecastHours(body, receivedAt, timeZone = 'Europe/Madrid') {
  const { hourly, hourly_units: units } = body ?? {}
  if (!Array.isArray(hourly?.time) || variables.some(([name, , unit]) => units?.[name] && units[name] !== unit)) {
    throw new DOMException('Invalid hourly weather response.', 'DataError')
  }
  const lastTime = Date.parse(receivedAt)
  // Daily timestamps are the start of the corresponding local day in Unix seconds.
  const daily = body.daily
  const days = Array.isArray(daily?.time) && body.daily_units?.daylight_duration === 's'
    ? daily.time.map((start, i) => ({ start, seconds: daily.daylight_duration?.[i], high: daily.temperature_2m_max?.[i] })) : []
  const hours = []
  const future = []
  for (const [index, seconds] of hourly.time.entries()) {
    if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 8640000000000) continue
    const hour = { validAt: new Date(seconds * 1000).toISOString(), availableAt: receivedAt }
    const day = days.findLast(item => Number.isSafeInteger(item.start) && item.start <= seconds)
    hour.daylightHours = day && seconds - day.start < 25 * 3600 && Number.isFinite(day.seconds)
      && day.seconds >= 0 && day.seconds <= 86400 ? day.seconds / 3600 : null
    const next = day && days.find(item => item.start > day.start)
    if (next && next.start - day.start <= 25 * 3600 && body.daily_units.temperature_2m_max === '°C'
      && Number.isFinite(next.high)) {
      // Noon UTC stays on the intended calendar date in all supported European cities.
      hour.outlook = { day: new Date((next.start + 43200) * 1000).toISOString().slice(0, 10), highC: next.high }
    }
    for (const [name, field] of variables) {
      const value = hourly[name]?.[index]
      hour[field] = Number.isFinite(value) ? value : null
    }
    if (variables.every(([, field]) => hour[field] === null)) continue
    if (seconds * 1000 <= lastTime) hours.push(hour)
    else future.push(hour)
  }
  if (!hours.length) throw new DOMException('No usable hourly weather.', 'DataError')
  // Future model hours never enter the observation cache. Store only the forecast
  // issued now, attached to the latest observation, not to backfilled hours.
  const local = new Intl.DateTimeFormat('en', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  })
  const stamp = time => {
    const parts = Object.fromEntries(local.formatToParts(time).map(part => [part.type, part.value]))
    return parts.year + '-' + parts.month + '-' + parts.day + ' ' + parts.hour
  }
  const day = shiftDay(stamp(lastTime).slice(0, 10), 1)
  const evening = future.find(hour => stamp(Date.parse(hour.validAt)) === day + ' 18')
  if (evening) {
    const forecast = summarizeWeather([...hours, ...future], evening.validAt)
    hours.at(-1).tomorrow = { day, temperatureC: forecast.temperatureC,
      relativeHumidityPct: forecast.relativeHumidityPct, surfacePressureHpa: forecast.surfacePressureHpa,
      maxSixHourChangeC: forecast.maxSixHourChangeC, daylightHours: evening.daylightHours }
  }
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
    daily: 'daylight_duration,temperature_2m_max', timezone: city.timeZone ?? 'Europe/Madrid', past_days: '2', forecast_days: '2',
    timeformat: 'unixtime', past_hours: '30', forecast_hours: '48',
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
    return forecastHours(body, new Date().toISOString(), city.timeZone ?? 'Europe/Madrid')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
}
