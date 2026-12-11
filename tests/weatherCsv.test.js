import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { csvHours, zonedEpochSeconds } from '../src/weather/openMeteoCsv.js'
import { summarizeWeather } from '../src/weather/snapshot.js'

const exported = readFileSync(new URL('../data/weather/open-meteo-41.44N2.20E29m.csv', import.meta.url), 'utf8')
const later = '2027-01-01T00:00:00.000Z'

function sample(rows, { timezone = 'Europe/Madrid', units = '°C' } = {}) {
  return [
    'latitude,longitude,elevation,utc_offset_seconds,timezone,timezone_abbreviation',
    `41.4,2.2,29.0,3600,${timezone},GMT+1`,
    '',
    `time,temperature_2m (${units}),relative_humidity_2m (%),surface_pressure (hPa)`,
    ...rows,
    '',
  ].join('\r\n')
}

test('the committed export becomes 72 UTC hourly records with the live API field names', () => {
  const { location, hours } = csvHours(exported, later)
  assert.deepEqual(location, { latitude: 41.441124, longitude: 2.2014387, timeZone: 'Europe/Madrid' })
  assert.equal(hours.length, 72)
  // 2026-12-09T00:00 in Madrid (winter, UTC+1) is 23:00 UTC the day before.
  assert.deepEqual(hours[0], {
    validAt: '2026-12-08T23:00:00.000Z', availableAt: later,
    temperatureC: 6.4, relativeHumidityPct: 81, surfacePressureHpa: 1027,
  })
  assert.equal(hours.at(-1).validAt, '2026-12-11T22:00:00.000Z')
  assert.equal(hours.at(-1).temperatureC, 8.3)
})

test('hours after the moment the file was received are forecasts and are dropped', () => {
  // Downloaded at 19:56 Madrid time: the 19:00 hour is the last observed one.
  const { hours } = csvHours(exported, '2026-12-11T18:56:44.000Z')
  assert.equal(hours.at(-1).validAt, '2026-12-11T18:00:00.000Z')
  assert.equal(hours.at(-1).temperatureC, 11.8)
})

test('imported hours feed the same snapshot as live weather', () => {
  const { hours } = csvHours(exported, later)
  const snapshot = summarizeWeather(hours, later)
  assert.equal(snapshot.temperatureC, 8.3)
  // Largest 6 h swing on 11 Dec: 16.4 °C at 13:00 minus 6.1 °C at 07:00 (14:00 vs 08:00 ties).
  assert.equal(snapshot.maxSixHourChangeC, 10.3)
})

test('wall-clock hours on DST change days use the offset of that hour', () => {
  assert.equal(new Date(zonedEpochSeconds('2026-03-29T03:00', 'Europe/Madrid') * 1000).toISOString(), '2026-03-29T01:00:00.000Z')
  assert.equal(new Date(zonedEpochSeconds('2026-03-29T01:00', 'Europe/Madrid') * 1000).toISOString(), '2026-03-29T00:00:00.000Z')
  assert.equal(new Date(zonedEpochSeconds('2026-07-01T12:00', 'Europe/Madrid') * 1000).toISOString(), '2026-07-01T10:00:00.000Z')
  assert.equal(new Date(zonedEpochSeconds('2026-07-01T12:00', 'GMT') * 1000).toISOString(), '2026-07-01T12:00:00.000Z')
  assert.ok(Number.isNaN(zonedEpochSeconds('2026-07-01 12:00', 'GMT')))
})

test('empty cells stay missing, and wrong units or files are rejected', () => {
  const { hours } = csvHours(sample(['2026-12-09T00:00,,81,1027.0']), later)
  assert.equal(hours[0].temperatureC, null)
  assert.equal(hours[0].relativeHumidityPct, 81)
  assert.throws(() => csvHours(sample(['2026-12-09T00:00,43.5,81,1027.0'], { units: '°F' }), later), { name: 'DataError' })
  assert.throws(() => csvHours(sample(['2026-12-09T00:00,6.4,81,1027.0'], { timezone: 'Mars/Olympus' }), later), { name: 'DataError' })
  assert.throws(() => csvHours('a,b\n1,2', later), { name: 'DataError' })
})
