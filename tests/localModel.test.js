import assert from 'node:assert/strict'
import { test } from 'node:test'
import { askModel, READING_SCHEMA, readingFromModel } from '../src/assistant/localModel.js'
import { suggestionFromReading } from '../src/assistant/suggestions.js'

const transcript = 'Avui em sento sense energia, em fiblen les cames i he passat el matí estirada.'

test('model answers are kept only when the quoted words were said', () => {
  const output = JSON.stringify({
    symptoms: ['tingling'], fatigue: '3', sleep: 'good', stress: 'unknown', activity: 'low',
    evidence: [
      { field: 'fatigue', quote: 'em sento sense energia' },
      { field: 'symptoms', quote: 'em fiblen les cames' },
      { field: 'activity', quote: 'he passat el matí estirada' },
      { field: 'sleep', quote: 'he dormit molt bé' },
    ],
  })
  const reading = readingFromModel(output, transcript)
  assert.deepEqual({ ...reading, evidence: undefined },
    { symptoms: ['tingling'], fatigue: '3', sleep: null, stress: null, activity: 'low', evidence: undefined })
  assert.deepEqual(suggestionFromReading(reading).answers, { symptoms: ['tingling'], fatigue: 3, activity: 0 })
})

test('Chinese quotes must appear in what was said', () => {
  const output = JSON.stringify({
    symptoms: ['other'], fatigue: 'unknown', sleep: 'bad', stress: 'unknown', activity: 'unknown',
    evidence: [{ field: 'symptoms', quote: '头有点晕' }, { field: 'sleep', quote: '一晚上没合眼' }],
  })
  const reading = readingFromModel(output, '今天头有点晕，昨晚还行')
  assert.equal(reading.sleep, null)
  assert.deepEqual(reading.symptoms, ['other'])
})

test('broken or unexpected output suggests nothing', () => {
  assert.equal(readingFromModel('not json', transcript), null)
  const reading = readingFromModel(JSON.stringify({ fatigue: '9', symptoms: ['fever'], evidence: [{ field: 'fatigue', quote: '' }] }), transcript)
  assert.deepEqual(suggestionFromReading(reading).answers, {})
})

test('the model is asked with the check-in schema and the text stays on the device engine', async () => {
  const calls = []
  const engine = {
    chat: { completions: { create: async request => {
      calls.push(request)
      return { choices: [{ message: { content: JSON.stringify({ symptoms: [], fatigue: '3', sleep: 'unknown', stress: 'unknown', activity: 'unknown', evidence: [{ field: 'fatigue', quote: 'sense energia' }] }) } }] }
    } } },
  }
  const reading = await askModel(engine, transcript)
  assert.equal(reading.fatigue, '3')
  assert.equal(calls[0].temperature, 0)
  assert.deepEqual(JSON.parse(calls[0].response_format.schema), READING_SCHEMA)
  assert.equal(calls[0].messages.at(-1).content, transcript)
})
