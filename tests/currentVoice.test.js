import test from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { INTERVIEW_FIELDS, questionsFor, parseAnswer, suggestFromText, suggestionFromReading } from '../src/assistant/current.js'
import { learnFromCheckIn, loadPhrasebook } from '../src/assistant/phrasebookStore.js'
import { createProfile, setConsent } from '../src/profiles/profileStore.js'
import { EMPTY_ANSWERS } from '../src/diary/answers.js'

test('the current check-in accepts the six exact measurements in four languages', () => {
  for (const text of [
    'Fatiga sis, estrès quatre, he dormit 7,5 hores, pols 70, 5000 passos, temperatura -0,2',
    'Fatiga seis, estrés cuatro, he dormido 7,5 horas, pulso 70, 5000 pasos, temperatura menos 0,2',
    'Fatigue six, stress four, slept 7.5 hours, 70 bpm, 5,000 steps, wrist temperature minus zero point two',
    '疲劳六，压力四，睡了七点五小时，静息心率七十，走了五千步，腕温偏差负零点二',
    '疲劳6 压力4 睡了7.5小时 心率70 步数5000 腕温-0.2',
    'fatigue 6 stress 4 sleep 7.5 pulse 70 steps 5000 temperature -0.2',
  ]) {
    assert.deepEqual(suggestFromText(text).answers, {
      fatigue: 6, stress: 4, sleepHours: 7.5, pulse: 70, steps: 5000, skin: -0.2,
    })
  }
})

test('interview accepts current ranges, skip and decimal replies', () => {
  for (const lang of ['ca-ES', 'es-ES', 'en-GB', 'zh-CN']) {
    for (const field of INTERVIEW_FIELDS) assert.ok(questionsFor(lang)[field])
  }
  for (const [field, words, expected] of [['fatigue', 'ten', 10], ['stress', '五', 5], ['skin', 'menos 0,3', -0.3],
    ['sleepHours', '7.5', 7.5], ['pulse', '72', 72], ['steps', '5,500', 5500]]) {
    assert.equal(parseAnswer(field, words).value, expected)
    assert.equal(parseAnswer(field, '跳过').skip, true)
  }
  for (const [field, words] of [['stress', '6'], ['fatigue', '0'], ['sleepHours', '18'], ['pulse', '20'],
    ['steps', '1.1'], ['skin', '-6'], ['fatigue', 'six or seven']]) assert.equal(parseAnswer(field, words), null)
})

test('ambiguous and invalid measurements stay blank even when a model offers a label', () => {
  const result = suggestFromText('fatigue 11, stress 3, stress 4, 17 hours, pulse 9, steps -4, temperature 37')
  assert.deepEqual(result.answers, {})
  assert.deepEqual(suggestionFromReading({ fatigue: '3', stress: 'high' }, result.blocked).answers, {})
  const qualitative = suggestFromText('I slept well and I am very tired').answers
  assert.equal(qualitative.sleep, 2)
  assert.equal(qualitative.sleepHours, undefined)
  assert.equal(qualitative.fatigue, 8)
})

test('native corrections preserve a 9/10, while old personal phrases retain their original meaning', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: id } = await createProfile()
  await setConsent(id, 'assistant', true)
  const transcript = 'I am very tired'
  const suggestion = suggestFromText(transcript)
  await learnFromCheckIn(id, { transcript, before: EMPTY_ANSWERS, suggested: suggestion.answers,
    native: true, saved: { ...EMPTY_ANSWERS, ...suggestion.answers, fatigue: 9 } })
  assert.equal(suggestFromText(transcript, await loadPhrasebook(id)).answers.fatigue, 9)
  const legacy = { entries: [{ phrase: 'no puc mes', field: 'fatigue', value: 4 }] }
  assert.equal(suggestFromText('No puc més', legacy).answers.fatigue, 10)
})
