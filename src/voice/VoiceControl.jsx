import { useEffect, useRef, useState } from 'react'
import { listenOnce, speak } from '../assistant/speech.js'
import { language, matchCommand, PAGES, repliesFor, speakableText } from './commands.js'
import { requestAction, setVoiceLanguage, useVoiceLanguage } from './voiceActions.js'
import './voiceControl.css'

const languages = [['ca-ES', 'Català'], ['es-ES', 'Castellano'], ['en-GB', 'English'], ['zh-CN', '中文']]
// What is on screen is written in Catalan, so it is read with a Catalan voice.
const PAGE_LANGUAGE = 'ca-ES'
const READABLE = 'h1, h2, h3, h4, p, li, dt, dd, legend'

const recognitionClass = () => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition ?? null
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

async function waitFor(find, ms = 4000) {
  for (let waited = 0; waited <= ms; waited += 100) {
    const found = find()
    if (found) return found
    await pause(100)
  }
  return null
}

// The visible text of a part of the page, in reading order, without buttons,
// hidden parts or the voice control itself.
function readableText(root) {
  if (!root) return ''
  const pieces = [...root.querySelectorAll(READABLE)]
    .filter(element => !element.querySelector(READABLE))
    .filter(element => !element.closest('button, .voice-control, [aria-hidden="true"], details:not([open]) > :not(summary)'))
    .filter(element => element.getClientRects().length > 0)
    .map(element => element.textContent)
  return speakableText(pieces)
}

// A microphone button on every page: one tap, one short command.
export default function VoiceControl({ page, allowed }) {
  const Recognition = recognitionClass()
  const lang = useVoiceLanguage()
  const [phase, setPhase] = useState('idle')
  const [heard, setHeard] = useState('')
  const [reply, setReply] = useState('')
  const [open, setOpen] = useState(false)
  const session = useRef(null)
  const mounted = useRef(true)

  useEffect(() => () => {
    mounted.current = false
    stopAll()
  }, [])

  // The panel closes by itself a while after the last reply, so it does not cover the page.
  useEffect(() => {
    if (!open || phase !== 'idle') return
    const timer = setTimeout(() => setOpen(false), 8000)
    return () => clearTimeout(timer)
  }, [open, phase, reply])

  function stopAll() {
    const current = session.current
    if (current) {
      current.stopped = true
      current.recognition?.abort()
    }
    session.current = null
    globalThis.speechSynthesis?.cancel()
    if (mounted.current) setPhase('idle')
  }

  async function say(text, current, speechLanguage = lang) {
    if (current.stopped) return
    if (mounted.current) {
      setReply(text)
      setPhase('speaking')
    }
    await speak(text, speechLanguage)
  }

  function goTo(pageId) {
    const hash = PAGES[pageId].hash
    if ((page || '') !== hash) window.location.hash = hash
  }

  async function run() {
    const current = { stopped: false, recognition: null }
    session.current = current
    const replies = repliesFor(lang)
    setOpen(true)
    setHeard('')
    setReply('')
    try {
      if (!Recognition) return await say(replies.unsupported, current)
      if (!allowed) return await say(replies.noConsent, current)
      setPhase('listening')
      const text = await listenOnce(Recognition, lang, current, value => { if (mounted.current) setHeard(value) },
        { isComplete: value => matchCommand(value) !== null, maxMs: 8000 })
      if (current.stopped) return
      const command = matchCommand(text)
      if (!command) return await say(text.trim() ? replies.unknown : replies.unheard, current)
      await perform(command, current, replies)
    } catch (cause) {
      if (!current.stopped && mounted.current) {
        setReply(cause?.name === 'NotAllowedError' ? 'Cal permetre el micròfon al navegador.' : replies.unknown)
      }
    } finally {
      if (session.current === current) session.current = null
      if (mounted.current && !current.stopped) setPhase('idle')
    }
  }

  async function perform(command, current, replies) {
    const name = command.page && PAGES[command.page].names[language(lang)]
    switch (command.action) {
      case 'go':
        if ((page || '') === PAGES[command.page].hash) return say(replies.here(name), current)
        goTo(command.page)
        return say(replies.go(name), current)
      case 'back':
        window.history.back()
        return say(replies.back, current)
      case 'scroll-down':
      case 'scroll-up':
        window.scrollBy({ top: (command.action === 'scroll-down' ? 1 : -1) * window.innerHeight * 0.8, behavior: 'smooth' })
        return setReply(command.action === 'scroll-down' ? '↓' : '↑')
      case 'stop':
        globalThis.speechSynthesis?.cancel()
        return setReply(replies.stop)
      case 'help':
        return say(replies.help, current)
      case 'read': {
        const text = readableText(document.querySelector('main'))
        if (!text) return say(replies.nothing, current)
        await say(replies.read, current)
        return say(text, current, PAGE_LANGUAGE)
      }
      case 'read-prediction': {
        if (!document.querySelector('.prediction')) goTo('previsio')
        const card = await waitFor(() => {
          const found = document.querySelector('.prediction')
          return found && !found.textContent.includes('Carregant') ? found : null
        })
        const text = readableText(card)
        return say(text || replies.nothing, current, text ? PAGE_LANGUAGE : lang)
      }
      case 'week': {
        if (!document.querySelector('.week-count')) goTo('home')
        const count = await waitFor(() => document.querySelector('.week-count'))
        return say(count?.textContent.trim() || replies.nothing, current, count ? PAGE_LANGUAGE : lang)
      }
      case 'interview':
      case 'note':
        goTo('registre')
        // Speak first, so the question or the recording does not pick up the reply.
        await say(command.action === 'interview' ? replies.interview : replies.note, current)
        if (!current.stopped) requestAction(command.action === 'interview' ? 'interview' : 'voice-note')
        return undefined
      default:
        return say(replies.unknown, current)
    }
  }

  const busy = phase !== 'idle'
  const label = { ca: 'Control per veu', es: 'Control por voz', en: 'Voice control', zh: '语音操作' }[language(lang)]
  return (
    <div className="voice-control">
      {open && <div className="voice-control-panel" role="status" aria-live="polite">
        <div className="voice-control-top">
          <select aria-label="Idioma de la veu" value={lang} disabled={busy}
            onChange={event => setVoiceLanguage(event.target.value)}>
            {languages.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          <button type="button" className="voice-control-close" aria-label="Tanca"
            onClick={() => { stopAll(); setOpen(false) }}>×</button>
        </div>
        {phase === 'listening' && <p className="voice-control-heard">{heard ? `«${heard}»` : '…'}</p>}
        {phase !== 'listening' && heard && <p className="voice-control-heard">«{heard}»</p>}
        {reply && <p lang={lang}>{reply}</p>}
      </div>}
      <button type="button" className={`voice-control-button${busy ? ' active' : ''}`}
        aria-label={busy ? `${label}: atura` : label} aria-pressed={busy}
        onClick={() => (busy ? stopAll() : run())}>
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {busy ? <rect x="7" y="7" width="10" height="10" rx="1.5" />
            : <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>}
        </svg>
      </button>
    </div>
  )
}
