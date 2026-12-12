import { readFileSync } from 'node:fs'
import { predictFatigue, VERSION } from '../src/prediction/fatiguePredict.js'

// Numeric test-only fixture. Columns hold the six inputs, label and Python reference output.
const [header, ...rows] = readFileSync(new URL('../tests/fixtures/syntheticSix.csv', import.meta.url), 'utf8')
  .trim().split(/\r?\n/)
const keys = header.split(',').slice(0, 6)
let absolute = 0
let baseline = 0
let disagreements = 0
for (const row of rows) {
  const values = row.split(',').map(Number)
  const input = Object.fromEntries(keys.map((key, index) => [key, values[index]]))
  const [, , , , , , actual, reference] = values
  const prediction = predictFatigue(input)
  absolute += Math.abs(prediction.score - actual)
  baseline += Math.abs(input.fatigue - actual)
  if (prediction.tomorrow_fatigue !== reference) disagreements++
}
console.log(JSON.stringify({ version: VERSION, synthetic: true, n: rows.length, disagreements,
  mae: absolute / rows.length, repeatTodayMae: baseline / rows.length }))
if (disagreements || rows.length !== 5340 || !Number.isFinite(absolute)) process.exitCode = 1
