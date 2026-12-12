import { DIARY_FEATURES, HIGH_FATIGUE_MIN, MIN_PAIRS, PREDICTED_SYMPTOMS, WEATHER_FEATURES, hasDiaryInput } from './baseline.js'

export const MODEL_VERSION = 'symptoms-ordinal-1'
const featureKeys = [...DIARY_FEATURES, 'recentFatigue', ...WEATHER_FEATURES]
const fatigueThresholds = [1, 2, HIGH_FATIGUE_MIN, 4]
const minFeatureRecords = 12
const minSymptomExamples = 5
const penalty = 0.06
const sigmoid = score => 1 / (1 + Math.exp(-score))

function describeFeature(rows, key) {
  const values = rows.map(row => row.features[key]).filter(Number.isFinite)
  if (values.length < minFeatureRecords) return null
  const mean = values.reduce((total, value) => total + value, 0) / values.length
  const deviation = Math.sqrt(values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length)
  return deviation > 1e-8 ? { key, mean, scale: Math.max(deviation, 0.5) } : null
}

function standardize(input, features) {
  return features.map(({ key, mean, scale }) => Number.isFinite(input[key])
    ? Math.max(-3, Math.min(3, (input[key] - mean) / scale)) : 0)
}

function fitOrdinal(rows, thresholds) {
  const features = featureKeys.map(key => describeFeature(rows, key)).filter(Boolean)
  const weights = features.map(() => 0)
  const points = rows.map(row => ({ rating: row.rating, input: standardize(row.features, features) }))
  const cutoffs = thresholds.map(threshold => {
    const positive = rows.filter(row => row.rating >= threshold).length
    return Math.log((positive + 0.5) / (rows.length - positive + 0.5))
  })
  const maxInputSize = points.reduce((max, { input }) =>
    Math.max(max, input.reduce((sum, value) => sum + value ** 2, 0)), 0)
  const step = Math.min(0.5, 4 / (maxInputSize + 1))

  // All cutoffs share one slope. Ordered labels and the common step preserve cutoff order.
  for (let iteration = 0; iteration < 160; iteration++) {
    const cutoffErrors = cutoffs.map(cutoff => sigmoid(cutoff) - 0.5)
    const weightErrors = weights.map(() => 0)
    for (const { rating, input } of points) {
      const score = weights.reduce((sum, weight, index) => sum + weight * input[index], 0)
      let totalError = 0
      cutoffs.forEach((cutoff, index) => {
        const error = sigmoid(cutoff + score) - Number(rating >= thresholds[index])
        cutoffErrors[index] += error
        totalError += error
      })
      input.forEach((value, index) => { weightErrors[index] += totalError * value })
    }
    cutoffs.forEach((cutoff, index) => {
      cutoffs[index] = cutoff - step * cutoffErrors[index] / (rows.length + 1)
    })
    weights.forEach((weight, index) => {
      weights[index] = weight - step * (weightErrors[index] / (rows.length * thresholds.length) + penalty * weight)
    })
  }
  return { features, weights, cutoffs }
}

function unavailableReason(count, positive, minExamples = 1) {
  if (!count) return 'no-valid-pairs'
  if (count < MIN_PAIRS) return 'below-minimum-pairs'
  if (positive < minExamples || count - positive < minExamples) return 'single-label'
  return null
}

export function fitFatigueModel(pairs, symptomPairs = []) {
  const validPairCount = pairs.length
  const high = pairs.filter(pair => pair.highFatigue).length
  const reason = unavailableReason(validPairCount, high)
  const symptoms = fitSymptoms(symptomPairs)
  return {
    version: MODEL_VERSION, validPairCount, reason, baselineRate: validPairCount ? high / validPairCount : null,
    baselineMean: validPairCount ? pairs.reduce((sum, pair) => sum + pair.fatigueScore, 0) / validPairCount : null,
    fatigue: reason ? null : fitOrdinal(pairs.map(pair => ({ features: pair.features, rating: pair.fatigueScore })), fatigueThresholds),
    symptoms,
  }
}

function inferOrdinal(model, input) {
  const values = standardize(input, model.features)
  const terms = model.features.map(({ key }, index) => ({
    key, value: input[key], contribution: values[index] * model.weights[index],
  }))
  const score = terms.reduce((sum, term) => sum + term.contribution, 0)
  return {
    cumulative: model.cutoffs.map(cutoff => sigmoid(cutoff + score)),
    factors: terms.filter(term => Math.abs(term.contribution) >= 0.02)
      .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)),
    weatherFeatures: model.features.map(({ key }) => key)
      .filter(key => WEATHER_FEATURES.includes(key) && Number.isFinite(input[key])),
  }
}

function fatigueForecast(model, input) {
  const { cumulative, ...details } = inferOrdinal(model, input)
  const boundaries = [1, ...cumulative, 0]
  const distribution = boundaries.slice(1).map((value, index) => boundaries[index] - value)
  // Discrete 10th to 90th percentiles can enclose more than 80% of model probability.
  const interval = [0.9, 0.1].map(tail => cumulative.filter(value => value > tail).length)
  return {
    ...details, distribution, interval, probability: cumulative[HIGH_FATIGUE_MIN - 1],
    expectedScore: cumulative.reduce((sum, value) => sum + value, 0),
  }
}

export function estimateFatigue(baseline, model = fitFatigueModel(baseline.pairs, baseline.symptomPairs)) {
  const { current, targetDay } = baseline
  const { version, validPairCount, baselineRate, baselineMean } = model
  const input = current?.features
  const symptoms = inferSymptoms(model.symptoms, input)
  const base = { version, targetDay, validPairCount, baselineRate, baselineMean, symptoms }
  const reason = current?.reason ?? (!current ? 'diary-disabled' : model.reason)
  if (reason) return { ...base, status: 'insufficient', reason, probability: null, factors: [], weatherFeatures: [] }
  const result = fatigueForecast(model.fatigue, input)
  const difference = result.probability - baselineRate
  return { ...base, status: 'estimated', ...result, direction: difference >= 0.1 ? 'higher'
    : difference <= -0.1 ? 'lower' : 'similar' }
}


// The app only needs the independent symptom estimators. Keep ordinal fatigue for historical benchmarks.
function fitSymptoms(symptomPairs) {
  return PREDICTED_SYMPTOMS.map(({ value }) => {
    const rows = symptomPairs.map(pair => ({ features: pair.features, rating: Number(pair.symptoms.includes(value)) }))
    const observed = rows.filter(row => row.rating).length
    const reason = unavailableReason(rows.length, observed, minSymptomExamples)
    return {
      key: value, validPairCount: rows.length, baselineRate: rows.length ? observed / rows.length : null, reason,
      fit: reason ? null : fitOrdinal(rows, [1]),
    }
  })
}

function inferSymptoms(models, input) {
  const symptomInput = hasDiaryInput(input)
  return models.map(({ key, fit, reason, validPairCount, baselineRate }) => {
    const base = { key, validPairCount, baselineRate }
    if (reason || !symptomInput) return { ...base, reason: reason ?? 'input-answers-missing', probability: null }
    const { cumulative, factors, weatherFeatures } = inferOrdinal(fit, input)
    return { ...base, probability: cumulative[0], factors, weatherFeatures }
  })
}

export function estimateSymptoms(baseline) {
  return inferSymptoms(fitSymptoms(baseline.symptomPairs), baseline.current?.features)
}
