import assert from 'node:assert/strict'
import test from 'node:test'
import { estimateFatigue, fitFatigueModel, inferFatigue } from '../src/prediction/model.js'

function pair(fatigue, highFatigue, temperatureC = null) {
  return { features: { fatigue, temperatureC }, highFatigue }
}

test('Laplace smoothing matches hand-calculated odds for two records', () => {
  const model = fitFatigueModel([pair(0, false), pair(4, true)])
  assert.deepEqual(model.labels, [1, 1])
  assert.deepEqual(model.features[0].counts, [[1, 0, 0, 0, 0], [0, 0, 0, 0, 1]])
  assert.ok(Math.abs(inferFatigue(model, { fatigue: 4 }).probability - 2 / 3) < 1e-12)
})

test('holds at 28 pairs, requires both labels and uses the person’s own history', () => {
  const low = pair(0, false)
  const high = pair(4, true)
  const current = { features: high.features }
  const pairs = [...Array(14).fill(low), ...Array(14).fill(high)]
  assert.equal(estimateFatigue({ current, pairs: pairs.slice(1) }).reason, 'below-minimum-pairs')
  assert.equal(estimateFatigue({ current, pairs: [] }).reason, 'no-valid-pairs')
  assert.equal(estimateFatigue({ current, pairs: Array(28).fill(low) }).reason, 'single-label')
  assert.equal(estimateFatigue({ current: { reason: 'input-fatigue-missing' }, pairs }).probability, null)
  const first = estimateFatigue({ current, pairs })
  const second = estimateFatigue({ current, pairs: pairs.map(row => ({ ...row, highFatigue: !row.highFatigue })) })
  assert.equal(first.direction, 'higher')
  assert.equal(second.direction, 'lower')
})
