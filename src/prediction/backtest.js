import { endOfMadridDay, shiftDay } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { PREDICTED_SYMPTOMS, calculatePersonalBaseline, diaryAsOf, indexPermittedWeather, predictionInput, resultOnDay } from './baseline.js'
import { estimateFatigue, fitFatigueModel } from './model.js'

const average = (days, score) => days.length
  ? days.reduce((sum, day) => sum + score(day), 0) / days.length : null

function scoreBinary(days, baselineRate) {
  const predicted = days.filter(day => day.probability !== null)
  const scored = predicted.filter(day => day.actual !== null)
  return {
    predictedDays: predicted.length, scoredDays: scored.length, coverage: predicted.length / days.length,
    modelBrier: average(scored, day => (day.probability - day.actual) ** 2),
    baselineBrier: average(scored, day => (baselineRate - day.actual) ** 2),
  }
}

export function backtest({ profile, diaryDays, weatherHours = [], lastDay }) {
  const firstDay = shiftDay(lastDay, -89)
  const trainThrough = shiftDay(lastDay, -21)
  const training = calculatePersonalBaseline({
    profile, diaryDays, weatherHours, cutoff: endOfMadridDay(trainThrough),
  })
  const model = fitFatigueModel(training.pairs.filter(pair => pair.targetDay >= firstDay),
    training.symptomPairs.filter(pair => pair.targetDay >= firstDay))
  const weather = indexPermittedWeather(profile, weatherHours)
  const diary = isConsentGranted(profile, 'diary') ? diaryDays : []
  const days = []
  for (let offset = -20; offset <= 0; offset++) {
    const targetDay = shiftDay(lastDay, offset)
    const inputDay = shiftDay(targetDay, -1)
    const visible = diaryAsOf(diary, profile.personId, Date.parse(endOfMadridDay(inputDay)))
    const targets = diaryAsOf(diary, profile.personId, Date.parse(endOfMadridDay(targetDay)))
    const current = predictionInput(inputDay, visible, weather)
    const prediction = estimateFatigue({ targetDay, current }, model)
    const label = resultOnDay(targets.get(targetDay))
    days.push({
      targetDay, predictionAt: current.forecastAt ?? null, probability: prediction.probability,
      actual: label.highFatigue == null ? null : Number(label.highFatigue),
      actualScore: label.fatigueScore ?? null, expectedScore: prediction.expectedScore ?? null,
      interval: prediction.interval ?? null, previousScore: current.features?.fatigue ?? null,
      reason: prediction.reason ?? label.reason ?? null,
      symptoms: prediction.symptoms.map(({ key, probability }) => ({
        key, probability, actual: label.symptoms ? Number(label.symptoms.includes(key)) : null,
      })),
    })
  }
  const fallbackReasons = {}
  for (const { reason } of days) if (reason) fallbackReasons[reason] = (fallbackReasons[reason] ?? 0) + 1
  const scored = days.filter(day => day.expectedScore !== null && day.actualScore !== null)
  const symptomScores = Object.fromEntries(PREDICTED_SYMPTOMS.map(({ value }, index) => {
    const { baselineRate, validPairCount, reason } = model.symptoms[index]
    return [value, { validPairCount, baselineRate, reason, ...scoreBinary(days.map(day => day.symptoms[index]), baselineRate) }]
  }))
  return {
    firstDay, trainThrough, lastDay, model, baselineRate: model.baselineRate, days, fallbackReasons,
    ...scoreBinary(days, model.baselineRate),
    modelMae: average(scored, day => Math.abs(day.expectedScore - day.actualScore)),
    baselineMae: average(scored, day => Math.abs(model.baselineMean - day.actualScore)),
    persistenceMae: average(scored, day => Math.abs(day.previousScore - day.actualScore)),
    intervalCoverage: average(scored, ({ interval: [low, high], actualScore }) => Number(actualScore >= low && actualScore <= high)),
    symptomScores,
  }
}
