import { normalizeAnswers, SCALES, SYMPTOMS } from '../diary/answers.js'
import { readCheckInText } from './localReader.js'
import { lookupPhrases } from './phrasebook.js'

// Readers answer with labels (localReader.js, localModel.js); the form stores option indices.
const scaleLabels = {
  fatigue: ['0', '1', '2', '3', '4'],
  sleep: ['bad', 'regular', 'good'],
  stress: ['low', 'moderate', 'high'],
  activity: ['low', 'moderate', 'high'],
}

const inFormOrder = values => SYMPTOMS.map(option => option.value).filter(value => values.includes(value))

// Only answers that were heard are returned; the rest stay as the patient left them.
export function suggestionFromReading(reading) {
  const answers = {}
  if (Array.isArray(reading?.symptoms)) {
    const heard = reading.symptoms.filter(item => item !== 'none')
    if (heard.length || reading.symptoms.includes('none')) answers.symptoms = inFormOrder(heard)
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

// Adds `extra` to `base`: scale answers only where base has none, symptoms
// joined. With `prefer: 'extra'` the extra answers win instead.
export function combineSuggestions(base, extra, { prefer = 'base' } = {}) {
  const [first, second] = prefer === 'extra' ? [extra, base] : [base, extra]
  const answers = { ...second.answers, ...first.answers }
  const evidence = { ...second.evidence, ...first.evidence }
  const symptomLists = [base.answers.symptoms, extra.answers.symptoms].filter(Array.isArray)
  if (symptomLists.length === 2) {
    const joined = inFormOrder([...new Set(symptomLists.flat())])
    // "Cap símptoma" only stands when nobody heard a symptom.
    answers.symptoms = joined.length ? joined : []
    evidence.symptoms = (base.answers.symptoms.length || !extra.answers.symptoms.length ? base : extra).evidence.symptoms
  }
  // A tiredness of 2 or more is also the Fatiga symptom on the form.
  if (answers.fatigue >= 2 && !answers.symptoms?.includes('fatigue')) {
    answers.symptoms = inFormOrder([...(answers.symptoms ?? []), 'fatigue'])
    evidence.symptoms ??= evidence.fatigue
  }
  normalizeAnswers({ symptoms: null, fatigue: null, sleep: null, stress: null, activity: null, ...answers })
  return { answers, evidence }
}

// Runs entirely on the device: the general rules, then the patient's own
// phrasebook, which wins because it was learnt from their corrections.
export function suggestFromText(text, book = null) {
  const rules = suggestionFromReading(readCheckInText(text))
  return combineSuggestions(rules, lookupPhrases(book, text), { prefer: 'extra' })
}

// Fields the assistant fills from one part of the text, for phrasebook lessons.
export const fieldsHeardIn = book => clause => Object.keys(suggestFromText(clause, book).answers)
