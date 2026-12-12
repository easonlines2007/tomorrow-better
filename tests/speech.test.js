import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assembleTranscript } from '../src/assistant/speech.js'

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
