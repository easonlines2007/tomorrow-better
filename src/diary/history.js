import { shiftDay, startOfWeek } from '../calendar.js'

export function summarizeHistory(records, today, length) {
  const latest = new Map(records.map(record => [record.localDay, record.revisions.at(-1)]))
  const firstDay = shiftDay(today, 1 - length)
  const monday = startOfWeek(today)
  const rows = Array.from({ length }, (_, offset) => {
    const localDay = shiftDay(firstDay, offset)
    return { localDay, answers: latest.get(localDay)?.answers ?? null }
  })
  return {
    rows,
    weekCount: rows.filter(row => row.localDay >= monday && row.answers).length,
    savedCount: rows.filter(row => row.answers).length,
    answeredCount: rows.filter(row => row.answers && Object.entries(row.answers).some(([key, value]) => key !== 'six' && value !== null)).length,
    fatigueCount: rows.filter(row => row.answers?.fatigue != null).length,
  }
}

// A seven-day goal. An unfinished day can still extend yesterday’s run.
export function weeklyStreak(rows) {
  let index = rows.length - 1
  if (!rows[index]?.answers) index--
  let days = 0
  while (days < 7 && rows[index - days]?.answers) days++
  return days
}
