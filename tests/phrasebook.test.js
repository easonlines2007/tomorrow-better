import assert from 'node:assert/strict'
import { test } from 'node:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { forgetPhrasebook, learnFromCheckIn, loadPhrasebook } from '../src/assistant/phrasebookStore.js'
import { createProfile, setConsent } from '../src/profiles/profileStore.js'
import { addLessons, lessonsFromCheckIn, lookupPhrases, MAX_PHRASES, phraseKey } from '../src/assistant/phrasebook.js'
import { fieldsHeardIn, suggestFromText } from '../src/assistant/suggestions.js'

const EMPTY = { symptoms: null, fatigue: null, sleep: null, stress: null, activity: null }
const learn = (book, session) => addLessons(book, lessonsFromCheckIn(session, fieldsHeardIn(book)))

test('phrase keys ignore accents, punctuation and opening fillers', () => {
  assert.equal(phraseKey('Avui, no puc més!'), 'no puc mes')
  assert.equal(phraseKey('Doncs avui em pesen les cames'), 'em pesen les cames')
  assert.equal(phraseKey('Avui'), null)
})

test('an answer the assistant missed is learnt and used next time', () => {
  const transcript = 'Avui no puc més, he dormit bé'
  const first = suggestFromText(transcript)
  assert.deepEqual(first.answers, { sleep: 2 })
  const book = learn(null, { transcript, before: EMPTY, suggested: first.answers, saved: { ...EMPTY, sleep: 2, fatigue: 4, symptoms: ['fatigue'] } })
  assert.deepEqual(book, { entries: [{ phrase: 'no puc mes', field: 'fatigue', value: 4 }] })

  const next = suggestFromText('Bon dia. Avui no puc més', book)
  assert.deepEqual(next.answers, { fatigue: 4, symptoms: ['fatigue'] })
  assert.equal(next.evidence.fatigue, 'Avui no puc més')
})

test('a corrected suggestion teaches the patient’s meaning, which then wins over the rules', () => {
  const transcript = 'Estic una mica cansada'
  const first = suggestFromText(transcript)
  assert.equal(first.answers.fatigue, 1)
  const book = learn(null, { transcript, before: EMPTY, suggested: first.answers, saved: { ...EMPTY, fatigue: 3, symptoms: ['fatigue'] } })
  assert.equal(suggestFromText('estic una mica cansada', book).answers.fatigue, 3)
})

test('nothing is learnt when it is unclear which words meant which answer', () => {
  const transcript = 'Avui no puc més. Em pesen les cames'
  const suggested = suggestFromText(transcript).answers
  assert.deepEqual(suggested, {})
  assert.equal(learn(null, { transcript, before: EMPTY, suggested, saved: { ...EMPTY, fatigue: 4 } }), null)
  assert.equal(learn(null, { transcript: 'No puc més', before: EMPTY, suggested: {}, saved: { ...EMPTY, fatigue: 4, stress: 2 } }), null)
  // Answers given before speaking are not lessons.
  assert.equal(learn(null, { transcript: 'No puc més', before: { ...EMPTY, fatigue: 4 }, suggested: {}, saved: { ...EMPTY, fatigue: 4 } }), null)
})

test('learnt symptoms join the ones the rules heard', () => {
  const book = learn(null, { transcript: 'Em couen els ulls', before: EMPTY, suggested: {}, saved: { ...EMPTY, symptoms: ['other'] } })
  assert.deepEqual(lookupPhrases(book, 'em couen els ulls').answers, { symptoms: ['other'] })
  assert.deepEqual(suggestFromText('Tinc dolor i em couen els ulls', book).answers, { symptoms: ['pain', 'other'] })
})

test('the phrasebook is stored with the profile and forgotten with the assistant permission', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: id } = await createProfile()
  const session = { transcript: 'No puc més', before: EMPTY, suggested: {}, saved: { ...EMPTY, fatigue: 4 } }
  await assert.rejects(learnFromCheckIn(id, session), { name: 'NotAllowedError' })

  await setConsent(id, 'assistant', true)
  assert.equal(await learnFromCheckIn(id, session), 1)
  assert.deepEqual(await loadPhrasebook(id), { entries: [{ phrase: 'no puc mes', field: 'fatigue', value: 4 }] })
  await forgetPhrasebook(id)
  assert.equal(await loadPhrasebook(id), null)

  await learnFromCheckIn(id, session)
  await setConsent(id, 'assistant', false)
  await setConsent(id, 'assistant', true)
  assert.equal(await loadPhrasebook(id), null)
})

test('relearning replaces the old meaning and the phrasebook stays small', () => {
  let book = addLessons(null, [{ phrase: 'no puc mes', field: 'fatigue', value: 4 }])
  book = addLessons(book, [{ phrase: 'no puc mes', field: 'fatigue', value: 3 }])
  assert.deepEqual(book.entries, [{ phrase: 'no puc mes', field: 'fatigue', value: 3 }])
  for (let i = 0; i < MAX_PHRASES + 5; i++) book = addLessons(book, [{ phrase: `frase ${i}`, field: 'stress', value: 1 }])
  assert.equal(book.entries.length, MAX_PHRASES)
})
