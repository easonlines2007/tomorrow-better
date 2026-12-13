import assert from 'node:assert/strict'
import { test } from 'node:test'
import { language, matchCommand, PAGES, repliesFor, speakableText } from '../src/voice/commands.js'
import { voiceControlEnabled } from '../src/voice/config.js'
import { markTaskBusy, waitForTask } from '../src/voice/voiceActions.js'

test('the switch: on by default, off for one visit with ?veu=0', () => {
  assert.equal(voiceControlEnabled(''), true)
  assert.equal(voiceControlEnabled('?prova=1'), true)
  assert.equal(voiceControlEnabled('?veu=0'), false)
})

const go = page => ({ action: 'go', page })
const act = action => ({ action })

test('opening pages in four languages', () => {
  assert.deepEqual(matchCommand('Obre l’historial'), go('historial'))
  assert.deepEqual(matchCommand('Abre las cuentas'), go('comptes'))
  assert.deepEqual(matchCommand('Open the visit summary'), go('visita'))
  assert.deepEqual(matchCommand('打开历史记录'), go('historial'))
  assert.deepEqual(matchCommand('去就诊摘要'), go('visita'))
  assert.deepEqual(matchCommand('打开账本'), go('comptes'))
  assert.deepEqual(matchCommand('previsió de fatiga'), go('previsio'))
  assert.deepEqual(matchCommand('Ves a la portada'), go('home'))
  assert.deepEqual(matchCommand('回到首页'), go('home'))
  assert.deepEqual(matchCommand('Permisos'), go('permisos'))
  assert.deepEqual(matchCommand('今天的记录'), go('registre'))
  assert.deepEqual(matchCommand('research'), go('recerca'))
  assert.deepEqual(matchCommand('打开更多'), go('mes'))
  assert.deepEqual(matchCommand('Obre Més'), go('mes'))
  assert.deepEqual(matchCommand('Today'), go('home'))
  assert.deepEqual(matchCommand('Despeses'), go('comptes'))
})

test('actions win over pages', () => {
  assert.deepEqual(matchCommand('Comença el registre'), act('interview'))
  assert.deepEqual(matchCommand('Hazme las preguntas'), act('interview'))
  assert.deepEqual(matchCommand('Start the check-in'), act('interview'))
  assert.deepEqual(matchCommand('开始记录'), act('interview'))
  assert.deepEqual(matchCommand('Grava una nota de veu'), act('note'))
  assert.deepEqual(matchCommand('record a voice note'), act('note'))
  assert.deepEqual(matchCommand('录一段语音笔记'), act('note'))
  assert.deepEqual(matchCommand('Llegeix la previsió'), act('read-prediction'))
  assert.deepEqual(matchCommand('明天会很累吗'), act('read-prediction'))
  assert.deepEqual(matchCommand('读一下预测'), act('read-prediction'))
  assert.deepEqual(matchCommand('Llegeix la pàgina'), act('read'))
  assert.deepEqual(matchCommand('读一下'), act('read'))
  assert.deepEqual(matchCommand('Quants dies he registrat aquesta setmana?'), act('week'))
  assert.deepEqual(matchCommand('这周记了几天'), act('week'))
  assert.deepEqual(matchCommand('Torna enrere'), act('back'))
  assert.deepEqual(matchCommand('返回'), act('back'))
  assert.deepEqual(matchCommand('Atura'), act('stop'))
  assert.deepEqual(matchCommand('别说了'), act('stop'))
  assert.deepEqual(matchCommand('Què puc dir?'), act('help'))
  assert.deepEqual(matchCommand('你能做什么'), act('help'))
  assert.deepEqual(matchCommand('scroll down'), act('scroll-down'))
  assert.deepEqual(matchCommand('往上'), act('scroll-up'))
})

test('"end" ends the listening; "stop" only silences', () => {
  for (const phrase of ['结束', '退出', '不用了', 'Acaba', 'Surt', 'Termina', 'end', 'exit', 'stop listening', "That's all"]) {
    assert.deepEqual(matchCommand(phrase), act('end'), phrase)
  }
  assert.deepEqual(matchCommand('停'), act('stop'))
  assert.deepEqual(matchCommand('stop'), act('stop'))
  assert.deepEqual(matchCommand('Atura'), act('stop'))
  assert.deepEqual(matchCommand('weekend'), null)
})

test('the voice control waits for a task it started, then resumes', async () => {
  let stopped = false
  const started = Date.now()
  // A task that never starts: give up after the start window.
  await waitForTask('never', () => stopped, { startMs: 60, stepMs: 10 })
  assert.ok(Date.now() - started < 300)

  // A task that starts, runs a while and ends.
  setTimeout(() => markTaskBusy('interview', true), 20)
  setTimeout(() => markTaskBusy('interview', false), 120)
  const begin = Date.now()
  await waitForTask('interview', () => stopped, { startMs: 1000, stepMs: 10 })
  assert.ok(Date.now() - begin >= 100)

  // Tapping the button while waiting stops the wait.
  markTaskBusy('voice-note', true)
  setTimeout(() => { stopped = true }, 30)
  await waitForTask('voice-note', () => stopped, { startMs: 1000, stepMs: 10 })
  markTaskBusy('voice-note', false)
})

test('nothing risky and nothing unknown', () => {
  assert.equal(matchCommand(''), null)
  assert.equal(matchCommand('hmm'), null)
  assert.equal(matchCommand('Esborra el perfil'), null)
  assert.equal(matchCommand('删除'), null)
})

test('every language has every reply and page name', () => {
  for (const code of ['ca-ES', 'es-ES', 'en-GB', 'zh-CN']) {
    const replies = repliesFor(code)
    for (const key of ['go', 'here', 'back', 'read', 'nothing', 'interview', 'note', 'stop', 'unknown', 'unheard', 'unsupported', 'end', 'listening', 'broken', 'noConsent', 'noAssistant', 'help']) {
      assert.ok(replies[key], `${code} ${key}`)
    }
    for (const page of Object.values(PAGES)) assert.ok(page.names[language(code)])
  }
  assert.equal(language('xx'), 'ca')
})

test('speakable text keeps whole pieces, once, within the limit', () => {
  assert.equal(speakableText(['Previsió de fatiga', '2 de desembre', '2 de desembre', 'Risc baix.']),
    'Previsió de fatiga. 2 de desembre. Risc baix.')
  assert.equal(speakableText(['a'.repeat(10), 'b'.repeat(10)], 15), 'a'.repeat(10))
  assert.equal(speakableText([' ', null]), '')
})
