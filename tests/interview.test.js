import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answerSuggestion, INTERVIEW_FIELDS, parseAnswer, QUESTIONS, questionsFor } from '../src/assistant/interview.js'

const value = (field, reply) => parseAnswer(field, reply)?.value

test('every language asks every question', () => {
  for (const script of Object.values(QUESTIONS)) {
    for (const key of [...INTERVIEW_FIELDS, 'retry', 'done']) assert.ok(script[key], key)
  }
  assert.equal(questionsFor('zh-CN'), QUESTIONS.zh)
  assert.equal(questionsFor('xx-XX'), QUESTIONS.ca)
})

test('fatigue is a number from 0 to 4, said as a digit, a word or a phrase', () => {
  assert.equal(value('fatigue', '3'), 3)
  assert.equal(value('fatigue', 'Tres'), 3)
  assert.equal(value('fatigue', 'cuatro'), 4)
  assert.equal(value('fatigue', 'three'), 3)
  assert.equal(value('fatigue', '三'), 3)
  assert.equal(value('fatigue', '我觉得是2'), 2)
  assert.equal(value('fatigue', '一点也不累'), 0)
  assert.equal(value('fatigue', 'estic molt cansada'), 3)
  assert.equal(parseAnswer('fatigue', '7'), null)
})

test('three-level questions take a word or 1 to 3', () => {
  assert.equal(value('stress', '低'), 0)
  assert.equal(value('stress', '不高'), 0)
  assert.equal(value('stress', '中'), 1)
  assert.equal(value('stress', '压力很大'), 2)
  assert.equal(value('stress', '3'), 2)
  assert.equal(value('stress', 'baix'), 0)
  assert.equal(value('stress', 'alto'), 2)
  assert.equal(value('stress', 'not high'), 0)
  assert.equal(value('sleep', '一般'), 1)
  assert.equal(value('sleep', '不好'), 0)
  assert.equal(value('sleep', '很好'), 2)
  assert.equal(value('sleep', 'Malament'), 0)
  assert.equal(value('sleep', 'pretty well'), 2)
  assert.equal(value('sleep', 'dos'), 1)
  assert.equal(value('activity', '很少'), 0)
  assert.equal(value('activity', '中等'), 1)
  assert.equal(value('activity', 'moderada'), 1)
  assert.equal(value('activity', '一'), 0)
  assert.equal(parseAnswer('activity', '5'), null)
})

test('symptoms: names, "none" and "other"', () => {
  assert.deepEqual(value('symptoms', 'Fatiga i dolor'), ['pain', 'fatigue'])
  assert.deepEqual(value('symptoms', '疼痛和发麻'), ['pain', 'tingling'])
  assert.deepEqual(value('symptoms', '没有'), [])
  assert.deepEqual(value('symptoms', 'Cap'), [])
  assert.deepEqual(value('symptoms', 'none'), [])
  assert.deepEqual(value('symptoms', 'altres'), ['other'])
  assert.equal(parseAnswer('symptoms', 'potser'), null)
})

test('skipping and silence', () => {
  assert.deepEqual(parseAnswer('stress', '跳过'), { skip: true })
  assert.deepEqual(parseAnswer('sleep', 'Passa'), { skip: true })
  assert.deepEqual(parseAnswer('fatigue', "I don't know"), { skip: true })
  assert.equal(parseAnswer('stress', ''), null)
})

test('an answer becomes a one-field suggestion quoting the reply', () => {
  assert.deepEqual(answerSuggestion('stress', 0, '低'), { answers: { stress: 0 }, evidence: { stress: '低' } })
})
