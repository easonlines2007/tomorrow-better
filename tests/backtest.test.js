import assert from 'node:assert/strict'
import test from 'node:test'
import { endOfMadridDay, shiftDay } from '../src/calendar.js'
import { demoPredictionData } from '../src/demo/predictionData.js'
import { DEMO_DAY } from '../src/demo/scenarios.js'
import { backtest } from '../src/prediction/backtest.js'

test('model fit and early forecasts are stable after an extreme late correction', () => {
  assert.equal(endOfMadridDay('2026-03-29'), '2026-03-29T21:59:59.999Z')
  const data = demoPredictionData('laia', true)
  const lastDay = shiftDay(DEMO_DAY, -1)
  const original = backtest({ ...data, lastDay })
  const altered = structuredClone(data)
  const record = altered.diaryDays.at(-1)
  record.revisions.push({ revision: 2, availableAt: endOfMadridDay(lastDay),
    answers: { ...record.revisions[0].answers, fatigue: 4, symptoms: ['pain', 'stiffness'] } })
  altered.weatherHours.push({ ...altered.weatherHours.at(-1), temperatureC: 99, surfacePressureHpa: 9999 })
  const result = backtest({ ...altered, lastDay })
  assert.deepEqual(result.model, original.model)
  assert.deepEqual(result.days.slice(0, -1), original.days.slice(0, -1))
  assert.equal(original.days.length, 21)
  const comparable = original.days.filter(day => day.actual !== null && day.probability !== null)
  assert.equal(original.scoredDays, comparable.length)
  assert.equal(original.modelBrier, comparable.reduce((sum, day) =>
    sum + (day.probability - day.actual) ** 2, 0) / comparable.length)
  assert.equal(original.modelMae, comparable.reduce((sum, day) =>
    sum + Math.abs(day.expectedScore - day.actualScore), 0) / comparable.length)
  const pain = original.days.flatMap(day => day.symptoms.filter(row => row.key === 'pain' &&
    row.actual !== null && row.probability !== null))
  assert.equal(original.symptomScores.pain.scoredDays, pain.length)
  assert.equal(original.symptomScores.pain.modelBrier, pain.reduce((sum, day) =>
    sum + (day.probability - day.actual) ** 2, 0) / pain.length)
})
