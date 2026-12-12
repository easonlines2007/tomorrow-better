import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readCheckInText } from '../src/assistant/localReader.js'
import { suggestFromText } from '../src/assistant/suggestions.js'

const fields = reading => ({ symptoms: reading.symptoms, fatigue: reading.fatigue, sleep: reading.sleep, stress: reading.stress, activity: reading.activity })

test('a Catalan check-in fills what was said, with the words it came from', () => {
  const { answers, evidence } = suggestFromText('Avui estic esgotada, tinc formigueig a les cames, he dormit fatal i no he sortit de casa.')
  assert.deepEqual(answers, { symptoms: ['fatigue', 'tingling'], fatigue: 4, sleep: 0, activity: 0 })
  assert.equal('stress' in answers, false)
  assert.equal(evidence.fatigue, 'Avui estic esgotada')
  assert.equal(evidence.sleep, 'he dormit fatal')
  assert.equal(evidence.activity, 'no he sortit de casa')
})

test('a Spanish check-in works the same way', () => {
  assert.deepEqual(fields(readCheckInText('Hoy estoy muy cansada y me duele la espalda. He dormido bien pero estoy muy agobiada; he paseado un rato.')),
    { symptoms: ['pain', 'fatigue'], fatigue: '3', sleep: 'good', stress: 'high', activity: 'moderate' })
})

test('negations do not become symptoms or the opposite answer', () => {
  assert.deepEqual(fields(readCheckInText('No estic cansada, no tinc dolor i no he dormit malament. Estic tranquil·la.')),
    { symptoms: null, fatigue: '0', sleep: 'regular', stress: 'low', activity: null })
  assert.equal(readCheckInText('No he dormit bé').sleep, 'bad')
  assert.equal(readCheckInText('No estic gaire cansada').fatigue, '1')
  assert.equal(readCheckInText('No estoy estresada').stress, 'low')
  assert.deepEqual(readCheckInText('No tinc cap símptoma').symptoms, ['none'])
  assert.deepEqual(suggestFromText('No tinc cap símptoma').answers, { symptoms: [] })
})

test('levels, accents and case', () => {
  assert.equal(readCheckInText('Estic una mica cansada').fatigue, '1')
  assert.equal(readCheckInText('ESTIC CANSADA').fatigue, '2')
  assert.equal(readCheckInText('He fet exercici al gimnàs').activity, 'high')
  assert.equal(readCheckInText('He dormit regular').sleep, 'regular')
  assert.equal(readCheckInText('un poc estressada').stress, 'moderate')
  assert.deepEqual(readCheckInText('Tinc rigidesa i una mica de mareig').symptoms, ['stiffness', 'other'])
})

test('unrelated or empty speech suggests nothing', () => {
  for (const text of ['', 'Hola, bon dia', 'Avui fa sol a Barcelona']) {
    assert.deepEqual(suggestFromText(text).answers, {})
  }
})
