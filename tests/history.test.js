import assert from 'node:assert/strict'
import test from 'node:test'
import { shiftDay, startOfWeek } from '../src/calendar.js'
import { EMPTY_ANSWERS } from '../src/diary/answers.js'
import { summarizeHistory, weeklyStreak } from '../src/diary/history.js'

function record(localDay, ...answers) {
  return { localDay, revisions: answers.map((fields, i) => ({
    revision: i + 1, answers: { ...EMPTY_ANSWERS, ...fields },
  })) }
}

test('latest revisions count once, with distinct missing days, skipped ratings and zero', () => {
  const records = [
    record('2026-07-06', { fatigue: 2 }, { fatigue: 1 }, { fatigue: 0 }),
    record('2026-07-07', { symptoms: [] }),
    record('2026-07-09', {}),
    record('2026-06-20', { fatigue: 1 }),
    record('2026-07-10', { fatigue: 3 }),
  ]
  const week = summarizeHistory(records, '2026-07-09', 7)
  assert.equal(week.weekCount, 3)
  assert.equal(week.savedCount, 3)
  assert.equal(week.answeredCount, 2)
  assert.equal(week.fatigueCount, 1)
  assert.equal(week.rows.at(-4).answers.fatigue, 0)
  assert.equal(week.rows.at(-3).answers.fatigue, null)
  assert.equal(week.rows.at(-2).answers, null)
  const month = summarizeHistory(records, '2026-07-09', 30)
  assert.equal(month.savedCount, 4)
  assert.equal(month.weekCount, 3)
  assert.equal(month.rows.length, 30)
})

test('calendar windows cross month, year and summer time changes', () => {
  assert.equal(startOfWeek('2027-01-01'), '2026-12-28')
  assert.equal(shiftDay('2026-03-30', -1), '2026-03-29')
  assert.equal(startOfWeek('2026-10-25'), '2026-10-19')
  assert.equal(summarizeHistory([], '2026-10-25', 7).savedCount, 0)
})

test('the weekly streak distinguishes a gap, a pending check-in and an edited day', () => {
  const today = '2027-01-03'
  const days = Array.from({ length: 8 }, (_, i) => record(shiftDay(today, -i), {}, { fatigue: 1 }))
  const streak = records => weeklyStreak(summarizeHistory(records, today, 7).rows)
  assert.equal(streak([]), 0)
  assert.equal(streak(days), 7)
  assert.equal(streak(days.slice(1)), 6)
  assert.equal(streak(days.slice(2)), 0)
  assert.equal(streak([days[0], days[1], days[3]]), 2)
  assert.equal(streak([days[0], days[2]]), 1)
})
