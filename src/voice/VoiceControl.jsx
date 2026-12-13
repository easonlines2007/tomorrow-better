import { useEffect, useRef, useState } from 'react'
import { listenOnce, speak } from '../assistant/speech.js'
import { language, matchCommand, PAGES, repliesFor, speakableText } from './commands.js'
import { requestAction, waitForTask } from './voiceActions.js'
import { language as appLanguage } from '../language.js'
import './voiceControl.css'

const languages = [['ca-ES', 'Català'], ['es-ES', 'Castellano'], ['en-GB', 'English'], ['zh-CN', '中文']]
// What is on screen is in the app's language, so it is read with that voice.
const pageSpeech = () => ({ en: 'en-GB', zh: 'zh-CN', ca: 'ca-ES' })[appLanguage] ?? 'ca-ES'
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

// A microphone button on every page: one tap starts listening for commands
// until the patient says "end".
export default function VoiceControl({ allowed }) {
  const Recognition = recognitionClass()
  // Follows the app's language unless the patient picks another one here.
  const [chosen, setChosen] = useState(null)
  const lang = chosen ?? pageSpeech()
  const [phase, setPhase] = useState('idle')
  const [heard, setHeard] = useState('')
  const [reply, setReply] = useState('')
  const [open, setOpen] = useState(false)
  const session = useRef(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    // Leaving the app (another app, screen off) ends the listening.
    const onHidden = () => { if (document.hidden) stopAll() }
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      document.removeEventListener('visibilitychange', onHidden)
      mounted.current = false
      stopAll()
    }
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

  // The loop outlives renders, so it reads the page and the consent live.
  const currentPage = () => window.location.hash.slice(1)
  const allowedNow = useRef(allowed)
  allowedNow.current = allowed

  function goTo(pageId) {
    const hash = PAGES[pageId].hash
    if (currentPage() !== hash) window.location.hash = hash
  }

  // Keeps listening after every command until the patient says "end" (or
  // taps the button, or leaves the page). Silence just starts another round.
  async function run() {
    const current = { stopped: false, recognition: null }
    session.current = current
    const replies = repliesFor(lang)
    setOpen(true)
    setHeard('')
    setReply('')
    let quickFailures = 0
    try {
      if (!Recognition) return await say(replies.unsupported, current)
      if (!allowed) return await say(replies.noConsent, current)
      while (!current.stopped) {
        if (!allowedNow.current) return await say(replies.noConsent, current)
        setPhase('listening')
        setHeard('')
        const started = performance.now()
        let text = ''
        try {
          text = await listenOnce(Recognition, lang, current, value => { if (mounted.current) setHeard(value) },
            { isComplete: value => matchCommand(value) !== null, maxMs: 8000 })
        } catch (cause) {
          // A refused microphone ends it; a passing recogniser error is one more failed round.
          if (cause?.name === 'NotAllowedError') throw cause
        }
        if (current.stopped) return
        if (!text.trim()) {
          // A recogniser that ends at once again and again is failing (no network, for instance).
          quickFailures = performance.now() - started < 1000 ? quickFailures + 1 : 0
          if (quickFailures >= 5) return await say(replies.broken, current)
          await pause(quickFailures ? 1000 : 150)
          continue
        }
        quickFailures = 0
        const command = matchCommand(text)
        if (!command) {
          await say(replies.unknown, current)
          continue
        }
        if (command.action === 'end') return await say(replies.end, current)
        await perform(command, current, replies)
      }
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
        if (currentPage() === PAGES[command.page].hash) return say(replies.here(name), current)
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
        return say(text, current, pageSpeech())
      }
      case 'read-prediction': {
        goTo('previsio')
        const card = await waitFor(() => {
          const found = document.querySelector('.prediction')
          return found && !found.querySelector('.reading-status') ? found : null
        })
        const text = readableText(card)
        return say(text || replies.nothing, current, text ? pageSpeech() : lang)
      }
      case 'week': {
        goTo('home')
        const week = await waitFor(() => document.querySelector('.week-strip'))
        const text = week?.getAttribute('aria-label')
        return say(text || replies.nothing, current, text ? pageSpeech() : lang)
      }
      case 'interview':
      case 'note':
        goTo('registre')
        // Speak first, so the question or the recording does not pick up the reply.
        await say(command.action === 'interview' ? replies.interview : replies.note, current)
        if (current.stopped) return undefined
        {
          const task = command.action === 'interview' ? 'interview' : 'voice-note'
          requestAction(task)
          // The task has the microphone now; listening resumes when it ends.
          if (mounted.current) setPhase('waiting')
          return waitForTask(task, () => current.stopped)
        }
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
            onChange={event => setChosen(event.target.value)}>
            {languages.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
          </select>
          <button type="button" className="voice-control-close" aria-label="Tanca"
            onClick={() => { stopAll(); setOpen(false) }}>×</button>
        </div>
        {heard && <p className="voice-control-heard">«{heard}»</p>}
        {phase === 'listening' && !heard
          ? <p lang={lang} className="voice-control-listening">{repliesFor(lang).listening}</p>
          : reply && <p lang={lang}>{reply}</p>}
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
