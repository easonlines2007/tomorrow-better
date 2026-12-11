import assert from 'node:assert/strict'
import test from 'node:test'
import { madridCalendarDay } from '../src/calendar.js'

test('Madrid midnight on both sides of the spring clock change', () => {
  assert.equal(madridCalendarDay('2026-03-28T22:59:59Z'), '2026-03-28')
  assert.equal(madridCalendarDay('2026-03-28T23:00:00Z'), '2026-03-29')
  assert.equal(madridCalendarDay('2026-03-29T21:59:59Z'), '2026-03-29')
  assert.equal(madridCalendarDay('2026-03-29T22:00:00Z'), '2026-03-30')
})

test('Madrid midnight on both sides of the autumn clock change', () => {
  assert.equal(madridCalendarDay('2026-10-24T21:59:59Z'), '2026-10-24')
  assert.equal(madridCalendarDay('2026-10-24T22:00:00Z'), '2026-10-25')
  assert.equal(madridCalendarDay('2026-10-25T22:59:59Z'), '2026-10-25')
  assert.equal(madridCalendarDay('2026-10-25T23:00:00Z'), '2026-10-26')
})

test('offset timestamps, Date objects and epoch milliseconds agree at New Year', () => {
  const timestamp = '2026-12-31T18:00:00-05:00'
  const instant = new Date(timestamp)
  for (const input of [timestamp, instant, instant.getTime()]) {
    assert.equal(madridCalendarDay(input), '2027-01-01')
  }
})

test('timestamps without a timezone and invalid instants are rejected', () => {
  assert.throws(() => madridCalendarDay('2026-12-31T23:00:00'), RangeError)
  assert.throws(() => madridCalendarDay(new Date(NaN)), RangeError)
  assert.throws(() => madridCalendarDay(null), TypeError)
})
