// Run node scripts/fitWeather.js > src/prediction/weatherModel.json to reproduce.
import { demoPredictionData } from '../src/demo/predictionData.js'
import { DEMO_TIME } from '../src/demo/scenarios.js'
import { calculatePersonalBaseline, WEATHER_FEATURES } from '../src/prediction/baseline.js'

const keys = [...WEATHER_FEATURES, 'fatigue', 'stress']
const rows = ['laia', 'marc'].flatMap(id => {
  const { pairs } = calculatePersonalBaseline({ ...demoPredictionData(id, true), cutoff: DEMO_TIME })
  const complete = pairs.filter(row => keys.every(key => Number.isFinite(row.features[key])))
  const mean = complete.reduce((sum, row) => sum + row.fatigueScore, 0) / complete.length
  // Center each person's outcome and convert differences from 0–4 to 1–10.
  return complete.map(row => ({ ...row.features, target: (row.fatigueScore - mean) * 9 / 4 }))
})
const average = fn => rows.reduce((sum, row) => sum + fn(row), 0) / rows.length
const terms = keys.map(key => {
  const center = average(row => row[key])
  const scale = Math.sqrt(average(row => (row[key] - center) ** 2))
  return { key, center, scale, weight: 0 }
})
const z = (row, term) => (row[term.key] - term.center) / term.scale
// Ridge regression. Today's fatigue and stress are controls, already in the base score.
for (let pass = 0; pass < 100; pass++) {
  for (const term of terms) {
    term.weight = average(row => z(row, term) * (row.target - terms.reduce((sum, other) =>
      other === term ? sum : sum + z(row, other) * other.weight, 0))) / (1 + 0.5)
  }
}
console.log(JSON.stringify({ samples: rows.length, terms: terms.filter(t => WEATHER_FEATURES.includes(t.key)) }, null, 2))
