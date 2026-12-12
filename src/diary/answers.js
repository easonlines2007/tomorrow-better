import { changes } from './symptomChanges.js'
import { normalizeInputs } from '../prediction/fatiguePredict.js'

export const EMPTY_ANSWERS = Object.freeze({
  symptoms: null, fatigue: null, sleep: null, stress: null, activity: null,
})

export const SYMPTOMS = [
  { value: 'fatigue', label: 'Fatiga' },
  { value: 'pain', label: 'Dolor' },
  { value: 'tingling', label: 'Formigueig' },
  { value: 'stiffness', label: 'Rigidesa' },
  { value: 'other', label: 'Altres' },
]

export const SCALES = [
  { key: 'fatigue', title: 'Fatiga', options: ['0', '1', '2', '3', '4'] },
  { key: 'sleep', title: 'Qualitat del son d’ahir a la nit', options: ['Dolenta', 'Regular', 'Bona'] },
  { key: 'stress', title: 'Estrès d’avui', options: ['Baix', 'Moderat', 'Alt'] },
  { key: 'activity', title: 'Activitat d’avui', options: ['Baixa', 'Moderada', 'Alta'] },
]

export function normalizeAnswers(raw) {
  const { symptoms } = raw
  const knownSymptoms = SYMPTOMS.map(option => option.value)
  if (symptoms !== null && (!Array.isArray(symptoms) || symptoms.some(item => !knownSymptoms.includes(item)))) {
    throw new TypeError('Invalid symptom choice.')
  }
  const answers = { symptoms: symptoms === null ? null : knownSymptoms.filter(item => symptoms.includes(item)) }
  for (const { key, options } of SCALES) {
    const value = raw[key]
    if (value !== null && (!Number.isInteger(value) || value < 0 || value >= options.length)) {
      throw new TypeError('Invalid scale choice.')
    }
    answers[key] = value
  }
  if (raw.changes != null) {
    if (!Array.isArray(raw.changes) || raw.changes.some(key => !Object.hasOwn(changes, key))) {
      throw new TypeError('Invalid symptom change.')
    }
    if (raw.changes.length) {
      answers.changes = Object.keys(changes).filter(key => raw.changes.includes(key))
      if (answers.symptoms?.length === 0) answers.symptoms = null
    }
  }
  if (raw.six) {
    answers.six = normalizeInputs(raw.six, true)
    // Only legacy consumers (symptoms and the whitelisted CSV) use coarse scales.
    const { fatigue, stress } = answers.six
    answers.fatigue = fatigue === null ? null : Math.round((fatigue - 1) * 4 / 9)
    answers.stress = stress === null ? null : Math.round((stress - 1) / 2)
  }
  return answers
}
