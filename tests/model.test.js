import assert from 'node:assert/strict'
import test from 'node:test'
import { estimateFatigue } from '../src/prediction/model.js'

function pair(fatigue, fatigueScore, temperatureC = null) {
  return { features: { fatigue, temperatureC }, fatigueScore, highFatigue: fatigueScore >= 3 }
}

test('two balanced extremes give a hand-checkable distribution with no varying inputs', () => {
  const pairs = [...Array(14).fill(pair(2, 0)), ...Array(14).fill(pair(2, 4))]
  const estimate = estimateFatigue({ current: { features: { fatigue: 2 } }, pairs })
  assert.deepEqual(estimate.distribution, [.5, 0, 0, 0, .5])
  assert.deepEqual(estimate.interval, [0, 4])
  assert.equal(estimate.expectedScore, 2)
  assert.equal(estimate.probability, .5)
  assert.deepEqual(estimate.factors, [])
})

test('keeps fatigue data requirements and learns opposite patterns from each history', () => {
  const pairs = [...Array(14).fill(pair(0, 1)), ...Array(14).fill(pair(4, 3))]
  const current = { features: { fatigue: 4 } }
  assert.equal(estimateFatigue({ current, pairs: pairs.slice(1) }).reason, 'below-minimum-pairs')
  assert.equal(estimateFatigue({ current, pairs: [] }).reason, 'no-valid-pairs')
  assert.equal(estimateFatigue({ current, pairs: Array(28).fill(pairs[0]) }).reason, 'single-label')
  assert.equal(estimateFatigue({ current: { reason: 'input-fatigue-missing' }, pairs }).probability, null)
  const first = estimateFatigue({ current, pairs })
  const second = estimateFatigue({ current, pairs: pairs.map(row => pair(row.features.fatigue, 4 - row.fatigueScore)) })
  assert.equal(first.direction, 'higher')
  assert.equal(second.direction, 'lower')
  assert.equal(first.factors[0].key, 'fatigue')
  assert.ok(first.factors[0].contribution > 0)
  assert.ok(second.factors[0].contribution < 0)
  assert.ok(first.distribution.every(value => value >= 0))
  assert.ok(Math.abs(first.distribution.reduce((sum, value) => sum + value, 0) - 1) < 1e-12)
  assert.ok(Math.abs(first.distribution.slice(3).reduce((sum, value) => sum + value, 0) - first.probability) < 1e-12)
})

test('symptom coverage is independent of fatigue and empty answers do not become signals', () => {
  const symptomPairs = [
    ...Array(14).fill({ features: { activity: 2 }, symptoms: ['pain'] }),
    ...Array(14).fill({ features: { activity: 0 }, symptoms: [] }),
  ]
  const run = features => estimateFatigue({ current: { features, reason: 'input-fatigue-missing' }, pairs: [], symptomPairs })
  const { probability, symptoms } = run({ activity: 2 })
  assert.equal(probability, null)
  assert.ok(symptoms.find(row => row.key === 'pain').probability > .5)
  assert.equal(symptoms.find(row => row.key === 'stiffness').reason, 'single-label')
  assert.equal(run({ temperatureC: 25 }).symptoms.find(row => row.key === 'pain').reason, 'input-answers-missing')
})

test('missing weather has a neutral contribution and cannot appear in explanations', () => {
  const pairs = [...Array(14).fill(pair(2, 1, 10)), ...Array(14).fill(pair(2, 3, 30))]
  const estimate = input => estimateFatigue({ current: { features: { fatigue: 2, ...input } }, pairs })
  assert.ok(estimate({ temperatureC: 30 }).probability > estimate({}).probability)
  assert.deepEqual(estimate({ temperatureC: 30 }).weatherFeatures, ['temperatureC'])
  assert.deepEqual(estimate({}).weatherFeatures, [])
  assert.deepEqual(estimate({}).factors, [])
})
