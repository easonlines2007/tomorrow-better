const dayInMadrid = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function madridCalendarDay(instant) {
  if (typeof instant === 'string') {
    // A local timestamp would otherwise be interpreted in the device's timezone.
    if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(instant)) {
      throw new RangeError('A timestamp needs an explicit timezone')
    }
    instant = Date.parse(instant)
  } else if (typeof instant !== 'number' && !(instant instanceof Date)) {
    throw new TypeError('Expected a Date, epoch milliseconds, or a timestamp')
  }

  const { year, month, day } = Object.fromEntries(
    dayInMadrid.formatToParts(instant).map(({ type, value }) => [type, value]),
  )
  return `${year.padStart(4, '0')}-${month}-${day}`
}

// Work on calendar labels; elapsed hours between two Madrid midnights can vary.
export function shiftDay(localDay, offset) {
  const date = new Date(localDay + 'T12:00:00Z')
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

export function startOfWeek(localDay) {
  const weekday = new Date(localDay + 'T12:00:00Z').getUTCDay()
  return shiftDay(localDay, -((weekday + 6) % 7))
}

export function profileInstant(profile, deviceTime = Date.now()) {
  return new Date(profile?.demo?.clock ?? deviceTime).toISOString()
}

export function endOfMadridDay(localDay) {
  const nextDay = shiftDay(localDay, 1)
  let time = Date.parse(nextDay + 'T00:00:00Z')
  while (madridCalendarDay(time - 3_600_000) === nextDay) time -= 3_600_000
  return new Date(time - 1).toISOString()
}
