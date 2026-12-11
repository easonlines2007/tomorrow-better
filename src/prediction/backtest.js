import { endOfMadridDay, shiftDay } from '../calendar.js'
import { calculatePersonalBaseline, diaryAsOf, inputAt, permittedWeatherHours, resultOnDay } from './baseline.js'
import { estimateFatigue, fitFatigueModel } from './model.js'

export function backtest({ profile, diaryDays, weatherHours, lastDay }) {
  const firstDay = shiftDay(lastDay, -89)
  const trainThrough = shiftDay(lastDay, -21)
  const training = calculatePersonalBaseline({
    profile, diaryDays, weatherHours, cutoff: endOfMadridDay(trainThrough),
  }).pairs.filter(pair => pair.targetDay >= firstDay)
  const model = fitFatigueModel(training)
  const weather = permittedWeatherHours(profile, weatherHours)
  const labels = diaryAsOf(diaryDays, profile.personId, Date.parse(endOfMadridDay(lastDay)))
  const days = []
  for (let offset = -20; offset <= 0; offset++) {
    const targetDay = shiftDay(lastDay, offset)
    const inputDay = shiftDay(targetDay, -1)
    const visible = diaryAsOf(diaryDays, profile.personId, Date.parse(endOfMadridDay(inputDay)))
    const current = inputAt(inputDay, visible.get(inputDay), weather)
    const prediction = estimateFatigue({ targetDay, current }, model)
    const label = resultOnDay(labels.get(targetDay))
    days.push({
      targetDay, predictionAt: current.forecastAt ?? null, probability: prediction.probability,
      actual: label.highFatigue == null ? null : Number(label.highFatigue),
      reason: prediction.reason ?? label.reason ?? null,
    })
  }
  const predicted = days.filter(day => day.probability !== null)
  const scored = predicted.filter(day => day.actual !== null)
  const baselineRate = training.length ? model.labels[1] / training.length : null
  const brier = probability => scored.length ? scored.reduce((sum, day) =>
    sum + (probability(day) - day.actual) ** 2, 0) / scored.length : null
  const fallbackReasons = {}
  for (const { reason } of days) if (reason) fallbackReasons[reason] = (fallbackReasons[reason] ?? 0) + 1
  return {
    firstDay, trainThrough, lastDay, model, baselineRate, days, predictedDays: predicted.length,
    scoredDays: scored.length, coverage: predicted.length / days.length, fallbackReasons,
    modelBrier: brier(day => day.probability), baselineBrier: brier(() => baselineRate),
  }
}
