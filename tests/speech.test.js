import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assembleTranscript, listenOnce } from '../src/assistant/speech.js'
import { parseAnswer } from '../src/assistant/interview.js'

// Like Android Chrome: sends what it hears, then keeps listening until stop().
function stubbornRecognition(script, log) {
  return class {
    start() {
      const results = []
      for (const [delay, transcript, isFinal] of script) {
        setTimeout(() => {
          results.push(Object.assign([{ transcript }], { isFinal }))
          this.onresult?.({ results: [...results] })
        }, delay)
      }
    }
    stop() { log.push('stop'); setTimeout(() => this.onend?.(), 5) }
    abort() { log.push('abort') }
  }
}

const options = field => ({ isComplete: text => parseAnswer(field, text) !== null, settleMs: 40, silenceMs: 120, maxMs: 1000, stopGraceMs: 50 })

test('a usable answer ends the listening without waiting for the browser', async () => {
  const log = []
  const started = Date.now()
  const reply = await listenOnce(stubbornRecognition([[10, '三', false]], log), 'zh-CN', {}, () => {}, options('fatigue'))
  assert.equal(reply, '三')
  assert.deepEqual(log, ['stop'])
  assert.ok(Date.now() - started < 300)
})

test('a partial word waits for the rest of the answer', async () => {
  // "一" alone would mean 1; the recogniser then completes it to "一般".
  const reply = await listenOnce(stubbornRecognition([[10, '一', false], [30, '一般', false]], []), 'zh-CN', {}, () => {}, options('sleep'))
  assert.equal(reply, '一般')
  assert.equal(parseAnswer('sleep', reply).value, 1)
})

test('unclear words end after a pause, silence after the time limit, and "He respost" at once', async () => {
  assert.equal(await listenOnce(stubbornRecognition([[10, 'hmm', false]], []), 'en-GB', {}, () => {}, options('stress')), 'hmm')
  const started = Date.now()
  assert.equal(await listenOnce(stubbornRecognition([], []), 'en-GB', {}, () => {}, { ...options('stress'), maxMs: 150 }), '')
  assert.ok(Date.now() - started < 500)

  const session = {}
  const pending = listenOnce(stubbornRecognition([[10, 'mmm', false]], []), 'ca-ES', session, () => {}, { ...options('stress'), silenceMs: 5000 })
  setTimeout(() => session.finish(), 40)
  assert.equal(await pending, 'mmm')
})

test('a browser that never reports the end after stop() does not block the next question', async () => {
  const Never = class { start() { setTimeout(() => this.onresult({ results: [Object.assign([{ transcript: '2' }], { isFinal: true })] }), 10) } stop() {} abort() {} }
  assert.equal(await listenOnce(Never, 'es-ES', {}, () => {}, options('stress')), '2')
})

const result = (transcript, isFinal) => Object.assign([{ transcript }], { isFinal })

test('final and still-pending pieces make one text', () => {
  assert.equal(assembleTranscript([result('Avui estic cansada', true), result('i he dormit', false)]),
    'Avui estic cansada i he dormit')
})

test('Android results that repeat earlier words are not doubled', () => {
  assert.equal(assembleTranscript([result('estic', true), result('estic cansada', true), result('estic cansada i', false)]),
    'estic cansada i')
  assert.equal(assembleTranscript([result('I am tired', true), result('tired', true)]), 'I am tired')
})

test('text shown but never marked final still counts', () => {
  assert.equal(assembleTranscript([result('我今天很累', false)]), '我今天很累')
  assert.equal(assembleTranscript([]), '')
})

test('denial and service errors stop the interview instead of submitting a partial answer', async () => {
  for (const [error, name] of [['not-allowed', 'NotAllowedError'], ['network', 'AbortError']]) {
    const Failing = class {
      start() {
        this.onresult({ results: [result('six', false)] })
        this.onerror({ error })
        this.onend()
      }
    }
    const session = {}
    await assert.rejects(listenOnce(Failing, 'en-GB', session), { name })
    assert.equal(session.recognition, null)
    assert.equal(session.finish, null)
  }
})
