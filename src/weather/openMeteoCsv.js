import { forecastHours } from './openMeteo.js'

const zoneFormats = new Map()

function zoneFormat(timeZone) {
  if (!zoneFormats.has(timeZone)) {
    zoneFormats.set(timeZone, new Intl.DateTimeFormat('en', {
      timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    }))
  }
  return zoneFormats.get(timeZone)
}

function zoneOffsetMs(timeZone, epochMs) {
  const parts = Object.fromEntries(zoneFormat(timeZone).formatToParts(epochMs).map(({ type, value }) => [type, value]))
  const wallMs = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return wallMs - Math.floor(epochMs / 1000) * 1000
}

// The CSV writes wall-clock hours in the requested timezone. Its single
// utc_offset_seconds is only right on one side of a DST change, so each hour
// is converted with the named zone instead.
export function zonedEpochSeconds(localTime, timeZone) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localTime)) return NaN
  const wallMs = Date.parse(localTime + ':00Z')
  if (!Number.isFinite(wallMs)) return NaN
  let epochMs = wallMs - zoneOffsetMs(timeZone, wallMs)
  epochMs = wallMs - zoneOffsetMs(timeZone, epochMs)
  return epochMs / 1000
}

function splitRow(line) {
  return line.split(',').map(cell => cell.trim())
}

function columnName(header) {
  const match = /^(.+?)\s*\((.+)\)$/.exec(header)
  return match ? { name: match[1], unit: match[2] } : { name: header, unit: undefined }
}

function cellNumber(cell) {
  return cell === '' || cell === undefined ? null : Number(cell)
}

// Turns an Open-Meteo CSV export into the same hourly records that the live
// API produces, so both sources share forecastHours' unit checks and the rule
// that hours after receivedAt are not yet observed.
export function csvHours(text, receivedAt = new Date().toISOString()) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/)
  const metaIndex = lines.findIndex(line => line.startsWith('latitude,'))
  const timeIndex = lines.findIndex(line => line.startsWith('time,'))
  if (metaIndex < 0 || timeIndex < 0) throw new DOMException('Not an Open-Meteo CSV export.', 'DataError')

  const meta = Object.fromEntries(splitRow(lines[metaIndex]).map((key, i) => [key, splitRow(lines[metaIndex + 1] ?? '')[i]]))
  const timeZone = meta.timezone || 'GMT'
  try {
    zoneFormat(timeZone)
  } catch {
    throw new DOMException('Unknown timezone in weather CSV.', 'DataError')
  }

  const columns = splitRow(lines[timeIndex]).map(columnName)
  const hourly = Object.fromEntries(columns.map(({ name }) => [name, []]))
  const hourlyUnits = Object.fromEntries(columns.filter(({ unit }) => unit).map(({ name, unit }) => [name, unit]))
  for (const line of lines.slice(timeIndex + 1)) {
    if (!line.trim()) break
    const cells = splitRow(line)
    columns.forEach(({ name }, i) => {
      hourly[name].push(name === 'time' ? zonedEpochSeconds(cells[i], timeZone) : cellNumber(cells[i]))
    })
  }

  return {
    location: { latitude: Number(meta.latitude), longitude: Number(meta.longitude), timeZone },
    hours: forecastHours({ hourly, hourly_units: hourlyUnits }, receivedAt),
  }
}
