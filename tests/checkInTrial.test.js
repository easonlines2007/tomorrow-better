import assert from 'node:assert/strict'
import test from 'node:test'
import { measureCheckIn } from '../src/demo/checkInTask.js'
import { prepareCheckInTrial } from '../src/demo/demoStore.js'

const task = { symptoms: [], fatigue: 3, sleep: 1, stress: 2, activity: 1 }

test('five matching answers must take strictly less than 30 seconds', () => {
  assert.deepEqual(measureCheckIn(29999.9, task), { elapsedMs: 29999, matches: true, passed: true })
  assert.deepEqual(measureCheckIn(30000, task), { elapsedMs: 30000, matches: true, passed: false })
  assert.equal(measureCheckIn(30001, task).passed, false)
  for (const invalid of [-1, NaN, Infinity]) assert.throws(() => measureCheckIn(invalid, task), RangeError)
})

test('omissions and different choices keep their timing but cannot pass', () => {
  for (const field of Object.keys(task)) {
    for (const value of [null, field === 'symptoms' ? ['pain'] : 0]) {
      const result = measureCheckIn(12345, { ...task, [field]: value })
      assert.deepEqual(result, { elapsedMs: 12345, matches: false, passed: false })
    }
  }
})

test('the trial cannot reset a demo in the regular notebook', async () => {
  await assert.rejects(prepareCheckInTrial(), { name: 'NotAllowedError' })
})
