import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { CheckInReading, createCheckInHandler, readCheckIn } from '../server/checkInAssistant.js'
import { requestReading, suggestionFromReading } from '../src/assistant/suggestions.js'

const reading = {
  symptoms: ['fatigue', 'tingling'], fatigue: '4', sleep: 'bad', stress: null, activity: 'low',
  evidence: [
    { field: 'fatigue', quote: 'estic esgotada' },
    { field: 'sleep', quote: 'he dormit fatal' },
    { field: 'activity', quote: 'no he sortit de casa' },
    { field: 'stress', quote: 'ignored: stress was not filled' },
  ],
}

function stubClient(response) {
  const calls = []
  return { calls, beta: { messages: { parse: async params => { calls.push(params); return response } } } }
}

test('a reading fills only what was heard, in the form\'s own option indices', () => {
  const { answers, evidence } = suggestionFromReading(reading)
  assert.deepEqual(answers, { symptoms: ['fatigue', 'tingling'], fatigue: 4, sleep: 0, activity: 0 })
  assert.equal('stress' in answers, false)
  assert.deepEqual(evidence, { fatigue: 'estic esgotada', sleep: 'he dormit fatal', activity: 'no he sortit de casa', symptoms: '' })
  assert.deepEqual(suggestionFromReading({ symptoms: ['none'] }).answers, { symptoms: [] })
  assert.deepEqual(suggestionFromReading({ symptoms: ['none', 'pain'] }).answers, { symptoms: ['pain'] })
  assert.deepEqual(suggestionFromReading({ fatigue: '7', sleep: 'excellent', symptoms: null }).answers, {})
})

test('the server asks Claude for a schema-checked reading and rejects refusals and bad input', async () => {
  assert.equal(CheckInReading.parse(reading).fatigue, '4')
  const client = stubClient({ stop_reason: 'end_turn', parsed_output: reading })
  assert.deepEqual(await readCheckIn(client, '  Avui estic esgotada  '), reading)
  const [params] = client.calls
  assert.equal(params.model, 'claude-opus-5-5')
  assert.equal(params.output_config.format.type, 'json_schema')
  assert.deepEqual(params.betas, ['server-side-fallback-2026-07-01'])
  assert.equal(params.fallbacks, 'default')
  assert.match(params.messages[0].content, /<transcript>\nAvui estic esgotada\n<\/transcript>/)

  await assert.rejects(readCheckIn(stubClient({ stop_reason: 'refusal', parsed_output: null }), 'hola'), { name: 'DataError' })
  await assert.rejects(readCheckIn(client, '   '), RangeError)
  await assert.rejects(readCheckIn(client, 'x'.repeat(2001)), RangeError)
})

test('the endpoint answers JSON, and the browser turns it into suggestions', async () => {
  const handler = createCheckInHandler(stubClient({ stop_reason: 'end_turn', parsed_output: reading }))
  const server = createServer(handler).listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    const fetchImpl = (path, init) => fetch(base + path, init)
    const suggestion = await requestReading('Avui estic esgotada', fetchImpl)
    assert.equal(suggestion.answers.fatigue, 4)
    const broken = await fetch(base + '/api/check-in-assistant', { method: 'POST', body: '{not json' })
    assert.equal(broken.status, 400)
    await assert.rejects(requestReading('', fetchImpl), { name: 'NetworkError' })
  } finally {
    server.close()
  }

  const refusing = createServer(createCheckInHandler(stubClient({ stop_reason: 'refusal', parsed_output: null }))).listen(0, '127.0.0.1')
  await new Promise(resolve => refusing.once('listening', resolve))
  try {
    const fetchImpl = (path, init) => fetch(`http://127.0.0.1:${refusing.address().port}${path}`, init)
    await assert.rejects(requestReading('hola', fetchImpl), { name: 'DataError' })
  } finally {
    refusing.close()
  }
})
