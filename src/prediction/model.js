import { MIN_PAIRS } from './baseline.js'

export const MODEL_VERSION = 'fatigue-nb-1'
const categoryCounts = { fatigue: 5, sleep: 3, stress: 3 }

function category(feature, value, temperatureBounds) {
  if (!Number.isFinite(value)) return null
  if (feature === 'temperatureC') {
    return temperatureBounds.findIndex(bound => value <= bound) + 1 || temperatureBounds.length + 1
  }
  return Number.isInteger(value) && value >= 0 && value < categoryCounts[feature] ? value + 1 : null
}

export function fitFatigueModel(pairs) {
  const temperatures = pairs.map(pair => pair.features.temperatureC).filter(Number.isFinite).sort((a, b) => a - b)
  const temperatureBounds = [...new Set([1, 2].map(n => temperatures[Math.ceil(temperatures.length * n / 3) - 1]))]
    .filter(bound => bound < temperatures.at(-1))
  const sizes = { ...categoryCounts }
  if (temperatureBounds.length) sizes.temperatureC = temperatureBounds.length + 1
  const features = Object.entries(sizes).map(([key, size]) => ({
    key, counts: [Array(size).fill(0), Array(size).fill(0)], totals: [0, 0],
  }))
  const labels = [0, 0]
  for (const pair of pairs) {
    const label = Number(pair.highFatigue)
    labels[label]++
    for (const feature of features) {
      const bin = category(feature.key, pair.features[feature.key], temperatureBounds)
      if (bin === null) continue
      feature.counts[label][bin - 1]++
      feature.totals[label]++
    }
  }
  return { version: MODEL_VERSION, validPairCount: pairs.length, labels, temperatureBounds, features }
}

function logLikelihoodRatio(feature, index) {
  const [low, high] = feature.counts
  return Math.log((high[index] + 1) / (feature.totals[1] + high.length)) -
    Math.log((low[index] + 1) / (feature.totals[0] + low.length))
}

export function inferFatigue(model, input) {
  let logOdds = Math.log((model.labels[1] + 1) / (model.labels[0] + 1))
  const factors = []
  for (const feature of model.features) {
    const bin = category(feature.key, input[feature.key], model.temperatureBounds)
    if (bin === null) continue
    const totals = feature.counts[0].map((count, i) => count + feature.counts[1][i])
    const usual = totals.indexOf(Math.max(...totals))
    const effect = logLikelihoodRatio(feature, bin - 1)
    logOdds += effect
    const contribution = effect - logLikelihoodRatio(feature, usual)
    if (Math.abs(contribution) > 1e-12) factors.push({ key: feature.key, contribution, bin, usualBin: usual + 1 })
  }
  factors.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
  return { probability: 1 / (1 + Math.exp(-logOdds)), factors }
}

export function estimateFatigue(baseline, model = fitFatigueModel(baseline.pairs)) {
  const { current, targetDay } = baseline
  const { labels, validPairCount, version } = model
  const baselineRate = validPairCount ? labels[1] / validPairCount : null
  const reason = current?.reason ?? (!current ? 'diary-disabled' : null) ??
    (!validPairCount ? 'no-valid-pairs' : validPairCount < MIN_PAIRS ? 'below-minimum-pairs'
      : labels.includes(0) ? 'single-label' : null)
  const base = { version, targetDay, validPairCount, baselineRate }
  if (reason) return { ...base, status: 'insufficient', reason, probability: null, factors: [] }
  const result = inferFatigue(model, current.features)
  const difference = result.probability - baselineRate
  return { ...base, status: 'estimated', ...result, direction: difference >= .1 - 1e-12 ? 'higher'
    : difference <= -.1 + 1e-12 ? 'lower' : 'similar' }
}
