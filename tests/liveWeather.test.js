import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { createProfile, setConsent } from '../src/profiles/profileStore.js'
import { fetchCityHours, forecastHours, isFreshWeather } from '../src/weather/openMeteo.js'
import { readWeatherAt, selectWeatherCity, updateCityWeather } from '../src/weather/weatherStore.js'

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
})

function fixture(now = Date.now()) {
  const last = Math.floor(now / 3_600_000) * 3600
  return { hourly: { time: [last - 21600, last, last + 3600], temperature_2m: [6, 0, 20],
    relative_humidity_2m: [null, 62, 80], surface_pressure: [1010, 1012, 1013] } }
}
const response = () => ({ ok: true, json: async () => fixture() })

test('empty, future and invalid measurements do not masquerade as current weather', () => {
  const received = '2026-12-02T12:45:00.000Z'
  const hours = forecastHours(fixture(Date.parse(received)), received)
  assert.equal(hours.length, 2)
  assert.equal(hours[0].relativeHumidityPct, null)
  assert.equal(hours[1].temperatureC, 0)
  assert.equal(hours[1].surfacePressureHpa, 1012)
  const legacy = fixture(Date.parse(received))
  delete legacy.hourly.surface_pressure
  assert.equal(forecastHours(legacy, received)[1].surfacePressureHpa, null)
  assert.equal(hours[1].availableAt, received)
  assert.equal(isFreshWeather(hours[1], Date.parse(received)), true)
  assert.equal(isFreshWeather(hours[1], Date.parse(received) + 3_600_000), false)
  assert.throws(() => forecastHours({ hourly: { time: [0] } }, received), { name: 'DataError' })
  assert.throws(() => forecastHours({ ...fixture(), hourly_units: { temperature_2m: '°F' } }, received), { name: 'DataError' })
})

test('request uses only city-level variables, no cookies or referrer, and can time out', async () => {
  await fetchCityHours('girona', { fetchImpl: async (url, init) => {
    assert.equal(url.origin + url.pathname, 'https://api.open-meteo.com/v1/forecast')
    assert.deepEqual([...url.searchParams.keys()].sort(), ['daily', 'forecast_days', 'forecast_hours', 'hourly', 'latitude', 'longitude', 'past_days', 'past_hours', 'timeformat', 'timezone'])
    assert.equal(url.searchParams.get('hourly'), 'temperature_2m,relative_humidity_2m,surface_pressure')
    assert.equal(url.searchParams.get('daily'), 'daylight_duration,temperature_2m_max')
    assert.equal(url.searchParams.get('timezone'), 'Europe/Madrid')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.referrerPolicy, 'no-referrer')
    return response()
  } })
  await assert.rejects(fetchCityHours('girona', { timeoutMs: 5, fetchImpl: (_, { signal }) =>
    new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))) }), { name: 'TimeoutError' })
})

test('no requests before opt-in and city choice; failed refresh preserves the previous snapshot', async () => {
  const { activePersonId: id } = await createProfile()
  let calls = 0
  const options = { fetchImpl: async () => { calls++; return response() } }
  assert.equal(await updateCityWeather(id, 'barcelona', options), false)
  await assert.rejects(selectWeatherCity(id, 'barcelona'), { name: 'NotAllowedError' })
  await setConsent(id, 'weather', true)
  assert.equal(await updateCityWeather(id, 'barcelona', options), false)
  assert.equal(calls, 0)
  await selectWeatherCity(id, 'barcelona')
  assert.equal(await updateCityWeather(id, 'barcelona', options), true)
  const cached = await readWeatherAt(id)
  assert.equal(cached.source, 'open-meteo')
  assert.equal(cached.maxSixHourChangeC, 6)
  assert.equal(await readWeatherAt(id, new Date(Date.parse(cached.availableAt) - 1)), null)
  await assert.rejects(updateCityWeather(id, 'barcelona', { fetchImpl: async () => ({ ok: true, json: async () => ({ hourly: { time: [] } }) }) }), { name: 'DataError' })
  await assert.rejects(updateCityWeather(id, 'barcelona', { fetchImpl: async () => { throw new TypeError('Offline') } }))
  assert.deepEqual(await readWeatherAt(id), cached)
  await setConsent(id, 'weather', false)
  assert.equal(await updateCityWeather(id, 'barcelona', options), false)
  assert.equal(await readWeatherAt(id), null)
  assert.equal(calls, 1)
})

test('late responses are discarded even after revoke/regrant or a round trip to another city', async () => {
  const { activePersonId: id } = await createProfile()
  await setConsent(id, 'weather', true)
  await selectWeatherCity(id, 'barcelona')
  for (const change of [
    async () => { await setConsent(id, 'weather', false); await setConsent(id, 'weather', true) },
    async () => { await selectWeatherCity(id, 'girona'); await selectWeatherCity(id, 'barcelona') },
  ]) {
    let markStarted, finish
    const started = new Promise(resolve => { markStarted = resolve })
    const delayed = updateCityWeather(id, 'barcelona', { fetchImpl: () => {
      markStarted()
      return new Promise(resolve => { finish = () => resolve(response()) })
    } })
    await started
    await change()
    finish()
    assert.equal(await delayed, false)
    assert.equal(await readWeatherAt(id), null)
  }
})

test('daylight is converted from seconds for the local day of each hour, including midnight', () => {
  const at = Date.parse('2026-12-11T23:00:00Z')
  const body = fixture(at)
  body.daily_units = { daylight_duration: 's' }
  body.daily = { time: [at / 1000 - 86400, at / 1000], daylight_duration: [36000, 34200] }
  const read = () => forecastHours(body, new Date(at).toISOString()).map(hour => hour.daylightHours)
  assert.deepEqual(read(), [10, 9.5])
  body.daily_units.temperature_2m_max = '°C'
  body.daily.temperature_2m_max = [20, 25]
  const [before, after] = forecastHours(body, new Date(at).toISOString())
  assert.deepEqual(before.outlook, { day: '2026-12-12', highC: 25 })
  assert.equal(after.outlook, undefined)
  body.daily.daylight_duration[1] = -1
  assert.deepEqual(read(), [10, null])
})
