import { CONSENT_VERSION } from '../consent/permissions.js'
import { generateDemoDiary, generateDemoWeather, getScenario } from './scenarios.js'

export function demoPredictionData(scenarioId, weatherEnabled) {
  const { id: personId } = getScenario(scenarioId)
  return {
    profile: { personId, weatherCityId: 'demo', demo: { scenarioId }, consentDecisions: [
      { purpose: 'diary', enabled: true, version: CONSENT_VERSION },
      { purpose: 'weather', enabled: weatherEnabled, version: CONSENT_VERSION },
    ] },
    diaryDays: generateDemoDiary(scenarioId).map(day => ({ personId, ...day })),
    weatherHours: weatherEnabled ? generateDemoWeather().map(hour => ({
      ...hour, personId, cityId: 'barcelona', source: 'demo',
    })) : [],
  }
}
