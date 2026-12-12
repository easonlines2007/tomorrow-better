import { CONSENT_VERSION } from '../src/consent/permissions.js'
import { DEMO_TIME, generateDemoDiary, generateDemoWeather, getScenario } from '../src/demo/scenarios.js'
import { calculatePersonalBaseline } from '../src/prediction/baseline.js'

const args = process.argv.slice(2)
const [scenarioId = 'laia', cutoff = DEMO_TIME, ...extra] = args.filter(value => value !== '--weather')
if (extra.length) {
  throw new Error('Usage: npm run baseline -- [laia|marc|nora|nou] [timestamp] [--weather]')
}
const weatherEnabled = args.includes('--weather')
const scenario = getScenario(scenarioId)
const profile = {
  personId: scenario.id, weatherCityId: 'demo',
  demo: { scenarioId },
  consentDecisions: [
    { purpose: 'diary', enabled: true, version: CONSENT_VERSION },
    { purpose: 'weather', enabled: weatherEnabled, version: CONSENT_VERSION },
  ],
}
const diaryDays = generateDemoDiary(scenarioId).map(day => ({ personId: scenarioId, ...day }))
const weatherHours = weatherEnabled ? generateDemoWeather().map(hour => ({
  ...hour, personId: scenarioId, cityId: 'barcelona', source: 'demo',
})) : []
const { cutoffAt, targetDay, validPairCount, highFatigueCount, highFatigueRate, reasons, decisions, pairs } =
  calculatePersonalBaseline({ profile, cutoff, diaryDays, weatherHours })
console.log(JSON.stringify({
  scenarioId, cutoffAt, targetDay, validPairCount, highFatigueCount, highFatigueRate, reasons,
  weatherEnabled, pairsWithWeather: pairs.filter(pair => pair.weather.status === 'used').length,
  decisions,
}, null, 2))
