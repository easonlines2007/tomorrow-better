import { SCALES, SYMPTOMS } from '../diary/answers.js'
import { CJK, clauses, normalize } from './localReader.js'

// The patient's own expressions, learnt on the device from their corrections:
// "avui no puc més" followed by a manual "Fatiga 4" teaches that phrase.
// A phrasebook is { entries: [{ phrase, field, value }] }, where value is the
// form's answer: an option index, or a symptom ('none' for "Cap símptoma").

export const MAX_PHRASES = 200
const FILLER = /^(avui|hoy|doncs|pues|bueno|be|mira|la veritat es que|la verdad es que|es que|crec que|creo que|em sembla que|me parece que|today|well|so|honestly|i think|i feel like) /
const CJK_FILLER = /^(今天|今日|嗯|那个|我觉得|我感觉|感觉|就是)/

// Learnt phrases are compared as plain words, so punctuation, accents and
// opening fillers ("avui", "today", "今天") do not stop a match. Chinese has no
// spaces, so its phrases are kept as runs of characters.
export function phraseKey(clause) {
  let key = normalize(clause).replace(/[^a-z0-9'㐀-鿿]+/g, ' ').trim()
  for (let i = 0; i < 3 && (FILLER.test(key) || CJK_FILLER.test(key)); i++) key = key.replace(FILLER, '').replace(CJK_FILLER, '').trim()
  if (CJK.test(key)) {
    const chinese = key.replace(/\s+/g, '')
    return chinese.length >= 2 && chinese.length <= 30 ? chinese : null
  }
  const words = key.split(' ').filter(Boolean)
  return words.length >= 2 && words.length <= 12 ? words.join(' ') : null
}

const contains = (key, phrase) => CJK.test(phrase) ? key.includes(phrase) : ` ${key} `.includes(` ${phrase} `)

const symptomOrder = value => value === 'none' ? -1 : SYMPTOMS.findIndex(option => option.value === value)

// What the phrasebook recognises in the text, in the form's answer format.
export function lookupPhrases(book, text) {
  const entries = [...(book?.entries ?? [])].sort((a, b) => b.phrase.length - a.phrase.length)
  const answers = {}
  const evidence = {}
  const symptoms = new Set()
  for (const clause of clauses(text)) {
    const key = phraseKey(clause)
    if (!key) continue
    for (const { phrase, field, value } of entries) {
      if (!contains(key, phrase)) continue
      if (field === 'symptoms') {
        symptoms.add(value)
        evidence.symptoms ??= clause.slice(0, 80)
      } else if (!(field in answers)) {
        answers[field] = value
        evidence[field] = clause.slice(0, 80)
      }
    }
  }
  if (symptoms.size) {
    const heard = [...symptoms].filter(value => value !== 'none').sort((a, b) => symptomOrder(a) - symptomOrder(b))
    answers.symptoms = heard
  }
  return { answers, evidence }
}

// Learns only when it is clear which words meant which answer:
// - a suggested answer the patient changed, traced back to the one part of
//   the text that produced it;
// - a single answer the assistant missed, when exactly one part of the text
//   was not understood.
// `heardIn(clause)` returns the fields the assistant fills from that clause.
export function lessonsFromCheckIn({ transcript, before, suggested, saved }, heardIn) {
  const parts = clauses(transcript).map(text => ({ key: phraseKey(text), fields: heardIn(text) }))
    .filter(part => part.key)
  const lessons = []

  for (const { key: field } of SCALES) {
    if (!(field in suggested) || saved[field] === null || saved[field] === suggested[field]) continue
    const sources = parts.filter(part => part.fields.includes(field))
    if (sources.length === 1) lessons.push({ phrase: sources[0].key, field, value: saved[field] })
  }

  const missed = []
  for (const { key: field } of SCALES) {
    if (!(field in suggested) && before[field] === null && saved[field] !== null) missed.push({ field, value: saved[field] })
  }
  const known = [...(suggested.symptoms ?? []), ...(before.symptoms ?? [])]
  for (const value of saved.symptoms ?? []) {
    if (!known.includes(value)) missed.push({ field: 'symptoms', value })
  }
  if (saved.symptoms?.length === 0 && !('symptoms' in suggested) && before.symptoms === null) {
    missed.push({ field: 'symptoms', value: 'none' })
  }
  // Ticking Fatiga alongside a tiredness of 2 or more is one answer, not two.
  const tired = missed.some(item => item.field === 'fatigue' && item.value >= 2)
  const answers = missed.filter(item => !(tired && item.field === 'symptoms' && item.value === 'fatigue'))
  const unheard = parts.filter(part => part.fields.length === 0)
  if (answers.length === 1 && unheard.length === 1) lessons.push({ phrase: unheard[0].key, ...answers[0] })
  return lessons
}

export function addLessons(book, lessons) {
  if (!lessons.length) return book
  const sameSlot = (entry, lesson) => entry.phrase === lesson.phrase && entry.field === lesson.field
    && (lesson.field !== 'symptoms' || entry.value === lesson.value)
  let entries = book?.entries ?? []
  for (const lesson of lessons) {
    entries = [...entries.filter(entry => !sameSlot(entry, lesson)), { phrase: lesson.phrase, field: lesson.field, value: lesson.value }]
  }
  return { entries: entries.slice(-MAX_PHRASES) }
}
