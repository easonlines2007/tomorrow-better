import { normalizeAnswers, SCALES, SYMPTOMS } from '../diary/answers.js'
import { readCheckInText } from './localReader.js'

// The reader answers with labels (localReader.js); the form stores option indices.
const scaleLabels = {
  fatigue: ['0', '1', '2', '3', '4'],
  sleep: ['bad', 'regular', 'good'],
  stress: ['low', 'moderate', 'high'],
  activity: ['low', 'moderate', 'high'],
}

// Only answers that were heard are returned; the rest stay as the patient left them.
export function suggestionFromReading(reading) {
  const answers = {}
  if (Array.isArray(reading?.symptoms)) {
    const heard = reading.symptoms.filter(item => item !== 'none')
    if (heard.length || reading.symptoms.includes('none')) {
      answers.symptoms = SYMPTOMS.map(option => option.value).filter(value => heard.includes(value))
    }
  }
  for (const { key } of SCALES) {
    const index = scaleLabels[key].indexOf(reading?.[key])
    if (index >= 0) answers[key] = index
  }
  normalizeAnswers({ symptoms: null, fatigue: null, sleep: null, stress: null, activity: null, ...answers })

  const evidence = {}
  for (const item of Array.isArray(reading?.evidence) ? reading.evidence : []) {
    if (item?.field in answers && typeof item.quote === 'string' && !evidence[item.field]) {
      evidence[item.field] = item.quote.slice(0, 80)
    }
  }
  for (const field of Object.keys(answers)) evidence[field] ??= ''
  return { answers, evidence }
}

// Runs entirely on the device: the text is not sent anywhere.
export function suggestFromText(text) {
  return suggestionFromReading(readCheckInText(text))
}
