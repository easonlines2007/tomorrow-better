const HOUR = 3_600_000
export const WEATHER_LOOKBACK_MS = 30 * HOUR

export function selectedCity(profile) {
  return profile.weatherCityId ?? (profile.demo ? 'barcelona' : null)
}

export function weatherSeries(profile) {
  const city = selectedCity(profile)
  return city === 'demo' ? [profile.personId, 'demo', 'barcelona'] : [profile.personId, 'open-meteo', city]
}

// The end of a pair must fall in the last 24 elapsed hours. Its partner can
// precede that window, but must be exactly six elapsed hours earlier.
export function summarizeWeather(hours, cutoff) {
  const asOf = Date.parse(cutoff)
  const byTime = new Map()
  for (const hour of hours) {
    const valid = Date.parse(hour.validAt)
    const available = Date.parse(hour.availableAt)
    if (!Number.isFinite(valid) || !Number.isFinite(available) || valid > asOf || available > asOf) continue
    const previous = byTime.get(valid)
    if (!previous || Date.parse(previous.availableAt) < available) byTime.set(valid, hour)
  }
  if (!byTime.size || !Number.isFinite(asOf)) return null
  const end = Math.max(...byTime.keys())
  const latest = byTime.get(end)
  let maxSixHourChangeC = null
  let availableAt = Date.parse(latest.availableAt)
  for (const [time, hour] of byTime) {
    if (time <= end - 24 * HOUR) continue
    const earlier = byTime.get(time - 6 * HOUR)
    if (!Number.isFinite(hour.temperatureC) || !Number.isFinite(earlier?.temperatureC)) continue
    const difference = Math.abs(hour.temperatureC - earlier.temperatureC)
    maxSixHourChangeC = Math.max(maxSixHourChangeC ?? 0, difference)
    availableAt = Math.max(availableAt, Date.parse(hour.availableAt), Date.parse(earlier.availableAt))
  }
  return {
    tomorrow: latest.tomorrow ?? null,
    outlook: latest.outlook ?? null,
    source: latest.source, cityId: latest.cityId, validAt: latest.validAt,
    availableAt: new Date(availableAt).toISOString(),
    temperatureC: latest.temperatureC, relativeHumidityPct: latest.relativeHumidityPct,
    surfacePressureHpa: latest.surfacePressureHpa, daylightHours: latest.daylightHours ?? null,
    maxSixHourChangeC: maxSixHourChangeC === null ? null : Math.round(maxSixHourChangeC * 100) / 100,
  }
}
