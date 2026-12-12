import { ranges } from '../prediction/fatiguePredict.js'
import { normalize } from './localReader.js'
import { parseAnswer as legacyAnswer, questionsFor as legacyQuestions } from './interview.js'
import { suggestFromText as readWords, suggestionFromReading as readLabels } from './suggestions.js'
import { lookupPhrases } from './phrasebook.js'

export { answerSuggestion } from './interview.js'
export const INTERVIEW_FIELDS = ['fatigue', 'stress', 'symptoms', 'sleepHours', 'pulse', 'steps', 'skin']
export const inputKey = field => field === 'sleepHours' ? 'sleep' : field === 'sleep' ? null : Object.hasOwn(ranges, field) ? field : null

const prompts = {
  ca: ['Quina fatiga tens, de l’1 al 10? Pots dir passa per saltar una pregunta.', 'I l’estrès, de l’1 al 5?',
    'Quantes hores has dormit?', 'Quin pols tens en repòs, en batecs per minut?', 'Quants passos has fet?', 'Quina és la variació de temperatura al canell en graus?'],
  es: ['¿Cuánta fatiga tienes, del 1 al 10? Puedes decir salta para pasar.', '¿Y el estrés, del 1 al 5?',
    '¿Cuántas horas has dormido?', '¿Qué pulso tienes en reposo, en latidos por minuto?', '¿Cuántos pasos has dado?', '¿Cuál es la variación de temperatura en la muñeca en grados?'],
  en: ['Rate your fatigue from 1 to 10. Say skip to skip any question.', 'Rate your stress from 1 to 5.',
    'How many hours did you sleep?', 'What is your resting pulse in beats per minute?', 'How many steps did you take?', 'What is your wrist temperature change in degrees?'],
  zh: ['今天疲劳程度从一到十分是几分？不想回答可以说跳过。', '今天压力从一到五分是几分？',
    '昨晚睡了几小时？', '静息心率每分钟多少次？', '今天走了多少步？', '腕温比平时变化了多少度？'],
}

export function questionsFor(language) {
  const script = legacyQuestions(language)
  const [fatigue, stress, sleepHours, pulse, steps, skin] = prompts[language.slice(0, 2)] ?? prompts.ca
  return { ...script, fatigue, stress, sleepHours, pulse, steps, skin }
}

const levels = { fatigue: [1, 3, 6, 8, 10], stress: [1, 3, 5] }
function rescale(result) {
  for (const [field, values] of Object.entries(levels)) {
    if (field in result.answers) result.answers[field] = values[result.answers[field]]
  }
  return result
}

export function currentBook(book) {
  if (!book || book.scale === 'six') return book
  return { scale: 'six', entries: book.entries.map(entry => ({
    ...entry, value: levels[entry.field]?.[entry.value] ?? entry.value,
  })) }
}

const words = ['zero cero', 'one un una uno', 'two dos dues', 'three tres', 'four quatre cuatro',
  'five cinc cinco', 'six sis seis', 'seven set siete', 'eight vuit ocho', 'nine nou nueve', 'ten deu diez']
const numerals = new Map(words.flatMap((group, i) => group.split(' ').map(word => [word, i])))
function chineseNumber(word) {
  const units = { 十: 10, 百: 100, 千: 1000, 万: 10000 }
  let total = 0
  let digits = ''
  for (const char of word.replaceAll('两', '二')) {
    if (!units[char]) digits += '零一二三四五六七八九'.indexOf(char)
    else {
      const n = Number(digits || 1)
      total = char === '万' ? (total + Number(digits) || 1) * units[char] : total + n * units[char]
      digits = ''
    }
  }
  return total ? total + Number(digits) : digits
}

function numbers(text) {
  return normalize(text).replace(/−/g, '-').replace(/\b(minus|menys|menos)\s+|负/g, '-')
    .replace(/\b[a-z]+\b/g, word => numerals.get(word) ?? word)
    .replace(/[零一二三四五六七八九十百千万两]+/g, chineseNumber)
    .replace(/(\d)\s*(?:point|punt|punto|coma|点)\s*(?=\d)/g, '$1.')
    .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(\d),(?=\d)/g, '$1.')
}

function valid(field, value) {
  const key = inputKey(field)
  const [min, max] = ranges[key]
  return value >= min && value <= max && (!['fatigue', 'stress', 'steps'].includes(key) || Number.isInteger(value))
}

export function parseAnswer(field, reply) {
  const symptom = legacyAnswer('symptoms', reply)
  if (field === 'symptoms' || symptom?.skip) return symptom
  const digits = numbers(reply).match(/[+-]?\d+(?:\.\d+)?/g)
  if (digits) return digits.length === 1 && valid(field, Number(digits[0])) ? { value: Number(digits[0]) } : null
  if (!levels[field]) return null
  const answer = legacyAnswer(field, reply)
  return answer ? { value: levels[field][answer.value] } : null
}

// Match only named quantities or unambiguous units. Never infer hours from
// sleep quality or a step count from exercise.
const quantities = {
  fatigue: 'fatigue|fatiga|cansament|cansancio|疲劳(?:程度)?',
  stress: 'stress|estres|压力',
  sleepHours: 'sleep|slept|dormit|dormido|son|sueno|睡眠|睡了',
  pulse: 'resting heart rate|heart rate|pulse|pols|pulso|心率|脉搏',
  steps: 'steps|passos|pasos|步数|走了',
  skin: '(?:wrist |skin )?temperature(?: change| deviation)?|temperatura(?: del canell)?|腕温(?:偏差|变化)?|皮温(?:偏差|变化)?',
}
const units = { sleepHours: 'hours?|hores?|horas?|小时', steps: 'steps|passos|pasos|步', pulse: 'bpm|ppm' }
const number = '([+-]?\\d+(?:\\.\\d+)?)'
const named = Object.entries(quantities).map(([field, names]) => [
  field, new RegExp('(?:' + names + ')\\s*(?:(?:level|of|is|de|es|for|是|为|:|：)\\s*)*' + number, 'g'),
])
const measured = Object.entries(units).map(([field, suffix]) => [
  field, new RegExp(number + '\\s*(?:' + suffix + ')', 'g'),
])

export function suggestFromText(text, book) {
  let rest = numbers(text)
  const exact = {}
  // Consume named readings before looking for units. In "pulse 70 steps
  // 5000", 70 belongs to pulse and cannot also be a step count.
  for (const [field, regex] of [...named, ...measured]) {
    rest = rest.replace(regex, (quote, digits, offset) => {
      if (field === 'steps' && /^[a-z]/.test(quote) && /\d\s*$/.test(rest.slice(0, offset))) return quote
      const value = Number(digits)
      const conflict = exact[field] && exact[field].value !== value
      exact[field] = { value: !conflict && valid(field, value) ? value : null, quote }
      return ' … '
    })
  }
  const personal = currentBook(book)
  const legacy = { entries: personal?.entries.filter(entry => !levels[entry.field]) ?? [] }
  const result = rescale(readWords(Object.keys(exact).length ? rest : text, legacy))
  const learned = lookupPhrases(personal, text)
  for (const field of Object.keys(levels)) {
    if (field in learned.answers) {
      result.answers[field] = learned.answers[field]
      result.evidence[field] = learned.evidence[field]
    }
  }
  for (const [field, { value, quote }] of Object.entries(exact)) {
    if (value === null) {
      delete result.answers[field]
      delete result.evidence[field]
    } else {
      result.answers[field] = value
      result.evidence[field] = quote
    }
  }
  result.blocked = Object.keys(exact)
  return result
}

export function suggestionFromReading(reading, blocked) {
  const result = rescale(readLabels(reading))
  for (const field of blocked) delete result.answers[field]
  return result
}

export function lessonAnswers(answers) {
  return { ...answers, fatigue: answers.six.fatigue, stress: answers.six.stress }
}
