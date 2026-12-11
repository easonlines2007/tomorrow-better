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
  return answers
}
