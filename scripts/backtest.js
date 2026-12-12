import { shiftDay } from '../src/calendar.js'
import { demoPredictionData } from '../src/demo/predictionData.js'
import { DEMO_DAY } from '../src/demo/scenarios.js'
import { backtest } from '../src/prediction/backtest.js'

for (const scenarioId of ['laia', 'marc']) {
  const weatherEnabled = !process.argv.includes('--no-weather')
  const data = demoPredictionData(scenarioId, weatherEnabled)
  const { model, days, ...summary } = backtest({ ...data, lastDay: shiftDay(DEMO_DAY, -1) })
  console.log(JSON.stringify({ scenarioId, weatherEnabled, modelVersion: model.version, trainingPairs: model.validPairCount,
    testDays: days.length, ...summary }))
}
