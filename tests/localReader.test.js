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

test('an English check-in, with its negations', () => {
  assert.deepEqual(fields(readCheckInText('I am exhausted and my legs are tingling. I didn’t sleep well, but I am not stressed; I stayed at home.')),
    { symptoms: ['tingling', 'fatigue'], fatigue: '4', sleep: 'bad', stress: 'low', activity: 'low' })
  assert.deepEqual(fields(readCheckInText('I’m a bit tired, my back hurts. I slept well and went for a walk.')),
    { symptoms: ['pain'], fatigue: '1', sleep: 'good', stress: null, activity: 'moderate' })
  assert.equal(readCheckInText('I am not tired').fatigue, '0')
  assert.equal(readCheckInText('Today I feel very tired').fatigue, '3')
  assert.equal(readCheckInText('There is no pain').symptoms, null)
  assert.deepEqual(readCheckInText('I have no symptoms').symptoms, ['none'])
})

test('a Chinese check-in, with its negations', () => {
  assert.deepEqual(fields(readCheckInText('今天累得不行，腿发麻，昨晚没睡好，压力很大，一直躺在床上。')),
    { symptoms: ['tingling', 'fatigue'], fatigue: '4', sleep: 'bad', stress: 'high', activity: 'low' })
  assert.deepEqual(fields(readCheckInText('今天有点累但是头不疼，睡得很好，很放松，下午去散步了')),
    { symptoms: null, fatigue: '1', sleep: 'good', stress: 'low', activity: 'moderate' })
  assert.equal(readCheckInText('我不累').fatigue, '0')
  assert.equal(readCheckInText('我今天没出门很累').fatigue, '3')
  assert.equal(readCheckInText('我今天没出门很累').activity, 'low')
  assert.deepEqual(readCheckInText('没有任何症状').symptoms, ['none'])
  assert.equal(readCheckInText('有点麻烦').symptoms, null)
})

test('a Chinese negation reaches the word through "feel" and "very"', () => {
  // Heard on a phone: "not feeling much stress" was read as high stress.
  assert.equal(readCheckInText('我今天没有感觉到很大的压力').stress, 'low')
  assert.equal(readCheckInText('没什么压力').stress, 'low')
  assert.equal(readCheckInText('压力没那么大').stress, 'low')
  assert.equal(readCheckInText('不是很紧张').stress, 'low')
  assert.equal(readCheckInText('今天压力很大').stress, 'high')
  assert.equal(readCheckInText('我没有感觉很累').fatigue, '1')
  assert.equal(readCheckInText('没有感觉到疼').symptoms, null)
  assert.equal(readCheckInText('没有睡得很好').sleep, 'bad')
  // The negation stays with its own verb.
  assert.equal(readCheckInText('今天没出门压力很大').stress, 'high')
  assert.equal(readCheckInText('今天没出门压力很大').activity, 'low')
})

test('negated stress in English and Catalan is low, not high', () => {
  assert.equal(readCheckInText("I don't feel much stress today").stress, 'low')
  assert.equal(readCheckInText("I'm not very stressed").stress, 'low')
  assert.equal(readCheckInText('No tinc gaire estrès').stress, 'low')
})

test('unrelated or empty speech suggests nothing', () => {
  for (const text of ['', 'Hola, bon dia', 'Avui fa sol a Barcelona', 'Good morning', '你好，今天天气不错']) {
    assert.deepEqual(suggestFromText(text).answers, {})
  }
})
