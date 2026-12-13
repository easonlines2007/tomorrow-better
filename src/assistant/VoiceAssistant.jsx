import Picker from '../Picker.jsx'
import { useEffect, useRef, useState } from 'react'
import { t, language as appLanguage } from '../language.js'
import { assembleTranscript, listenOnce, speak } from './speech.js'
import { suggestFromText, suggestionFromReading, answerSuggestion, INTERVIEW_FIELDS, parseAnswer, questionsFor } from './current.js'
import { forgetPhrasebook, loadPhrasebook } from './phrasebookStore.js'
import { askModel, deleteModel, loadModel, modelDownloaded, modelForDevice } from './localModel.js'
import { useTaskBusy, useVoiceAction } from '../voice/voiceActions.js'

const languages = [['ca-ES', 'Català'], ['es-ES', 'Castellano'], ['en-GB', 'English'], ['zh-CN', '中文']]

function recognitionClass() {
  return globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition ?? null
}

const review = count => t('Propostes') + ' · ' + count + '. ' + t('Revisa les respostes i desa el registre.')

// `onSuggest(suggestion, transcript, { onlyEmpty })` fills the form and
// returns how many answers it filled.
export default function VoiceAssistant({ personId, onSuggest, onForget }) {
  const Recognition = recognitionClass()
  const [phase, setPhase] = useState(Recognition ? 'idle' : 'review')
  const [speechLanguage, setLanguage] = useState(null)
  const language = speechLanguage ?? ({ en: 'en-GB', zh: 'zh-CN', ca: 'ca-ES' })[appLanguage]
  const [transcript, setTranscript] = useState('')
  const [message, setMessage] = useState(Recognition ? '' : 'Aquest navegador no reconeix la veu. Pots escriure com et trobes.')
  const [book, setBook] = useState(null)
  const [model, setModel] = useState({ id: null, state: 'checking', progress: 0 })
  const [modelMessage, setModelMessage] = useState('')
  const [asking, setAsking] = useState(null)
  const recognition = useRef(null)
  const interview = useRef(null)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      recognition.current?.abort()
      stopInterview()
    }
  }, [])

  // Asks each question aloud, listens for a short reply and fills the answer.
  // An unclear reply is asked once more; then the question is left for the patient.
  async function startInterview() {
    const session = { stopped: false, recognition: null }
    interview.current = session
    const script = questionsFor(language)
    let filled = 0
    setMessage('')
    setPhase('interview')
    try {
      for (const [index, field] of INTERVIEW_FIELDS.entries()) {
        for (let attempt = 0; attempt < 2; attempt++) {
          setAsking({ index, question: script[field], heard: '' })
          // The first question is spoken straight from the tap, as mobile browsers require.
          await speak(attempt ? `${script.retry} ${script[field]}` : script[field], language)
          if (session.stopped) return
          if (mounted.current) setAsking(previous => previous && { ...previous, listening: true })
          const reply = await listenOnce(Recognition, language, session,
            heard => { if (mounted.current && !session.stopped) setAsking(previous => previous && { ...previous, heard }) },
            // Moves on as soon as a usable answer has been said, without waiting for the browser.
            { isComplete: text => parseAnswer(field, text) !== null })
          if (session.stopped) return
          const result = parseAnswer(field, reply)
          if (!result) continue
          if (!result.skip) filled += onSuggest(answerSuggestion(field, result.value, reply), reply, { fromInterview: true })
          break
        }
      }
      if (mounted.current) setMessage(filled
        ? review(filled)
        : 'No he pogut omplir cap resposta. Pots respondre a mà.')
      await speak(script.done, language)
    } catch (cause) {
      if (mounted.current && !session.stopped) setMessage(cause?.name === 'NotAllowedError'
        ? 'Cal permetre el micròfon al navegador per respondre les preguntes.'
        : 'Les preguntes s’han aturat. Pots continuar a mà.')
    } finally {
      if (interview.current === session) interview.current = null
      if (mounted.current && !session.stopped) {
        setAsking(null)
        setPhase(previous => previous === 'interview' ? (transcript ? 'review' : 'idle') : previous)
      }
    }
  }

  function stopInterview() {
    const session = interview.current
    if (!session) return
    session.stopped = true
    globalThis.speechSynthesis?.cancel()
    session.recognition?.abort()
    interview.current = null
    if (mounted.current) {
      setAsking(null)
      setPhase(transcript ? 'review' : 'idle')
      setMessage('Has aturat les preguntes. Les respostes omplertes es mantenen.')
    }
  }

  useEffect(() => {
    let active = true
    loadPhrasebook(personId).then(data => { if (active) setBook(data) }).catch(() => {})
    return () => { active = false }
  }, [personId])

  useEffect(() => {
    let active = true
    modelForDevice().then(id => {
      if (active) setModel({ id, state: !id ? 'unsupported' : modelDownloaded() ? 'downloaded' : 'absent', progress: 0 })
    })
    return () => { active = false }
  }, [])

  function listen() {
    try { startListening() } catch {
      recognition.current = null
      setMessage('No s’ha pogut reconèixer la veu. Pots tornar-ho a provar o escriure.')
      setPhase('review')
    }
  }

  function startListening() {
    const listener = new Recognition()
    listener.lang = language
    listener.continuous = true
    listener.interimResults = true
    let heard = ''
    let failed = false
    listener.onresult = event => {
      if (recognition.current !== listener || failed || !mounted.current) return
      heard = assembleTranscript(event.results).slice(0, 2000)
      setTranscript(heard)
    }
    listener.onerror = event => {
      if (!mounted.current || recognition.current !== listener) return
      failed = true
      setPhase('review')
      setMessage(event.error === 'not-allowed'
        ? 'Cal permetre el micròfon al navegador per parlar amb l’assistent.'
        : event.error === 'no-speech'
          ? 'No t’he sentit. Torna-ho a provar més a prop del micròfon o escriu-ho.'
          : 'No s’ha pogut reconèixer la veu. Pots tornar-ho a provar o escriure.')
    }
    listener.onend = () => {
      if (recognition.current !== listener) return
      recognition.current = null
      if (!mounted.current) return
      setPhase('review')
      // Fill straight away so a tired patient needs no extra tap; the text stays editable.
      if (heard && !failed) read(heard)
      else if (!failed) setMessage('No t’he sentit. Torna-ho a provar o escriu com et trobes.')
    }
    recognition.current = listener
    setTranscript('')
    setMessage('')
    setPhase('listening')
    listener.start()
  }

  async function read(text = transcript) {
    if (!text.trim()) return
    const suggestion = suggestFromText(text, book)
    const count = onSuggest(suggestion, text)
    const useModel = model.state === 'downloaded' || model.state === 'ready'
    setMessage(count
      ? review(count)
      : useModel ? '' : 'No he trobat cap resposta clara. Prova amb frases curtes com «estic molt cansada» o respon a mà.')
    if (!useModel) return

    // The on-device model is slower: it only fills what is still empty.
    setPhase('thinking')
    try {
      const engine = await loadModel(model.id)
      if (!mounted.current) return
      setModel(previous => ({ ...previous, state: 'ready' }))
      const reading = await askModel(engine, text)
      if (!mounted.current) return
      const extra = reading ? onSuggest(suggestionFromReading(reading, suggestion.blocked), text, { onlyEmpty: true }) : 0
      const total = count + extra
      setMessage(total
        ? review(total)
        : 'No he trobat cap resposta clara. Pots dir-ho d’una altra manera o respondre a mà.')
    } catch {
      if (mounted.current) setMessage(count
        ? review(count) + ' ' + t('El model no ha pogut ajudar aquesta vegada.')
        : 'El model d’IA del mòbil no ha pogut llegir-ho. Pots respondre a mà.')
    } finally {
      if (mounted.current) setPhase('review')
    }
  }

  async function download() {
    setModelMessage('')
    setModel(previous => ({ ...previous, state: 'downloading', progress: 0 }))
    try {
      await loadModel(model.id, progress => {
        if (mounted.current) setModel(previous => ({ ...previous, progress }))
      })
      if (mounted.current) setModel(previous => ({ ...previous, state: 'ready' }))
    } catch {
      if (!mounted.current) return
      setModel(previous => ({ ...previous, state: 'absent' }))
      setModelMessage('No s’ha pogut descarregar el model. Comprova la connexió i l’espai lliure i torna-ho a provar.')
    }
  }

  async function removeModel() {
    setModelMessage('')
    try {
      await deleteModel(model.id)
      if (mounted.current) setModel(previous => ({ ...previous, state: 'absent' }))
    } catch {
      if (mounted.current) setModelMessage('No s’ha pogut esborrar el model.')
    }
  }

  async function forget() {
    if (!window.confirm(t('Vols que l’assistent oblidi les expressions que ha après de tu?'))) return
    try {
      onForget()
      await forgetPhrasebook(personId)
      if (mounted.current) setBook(null)
    } catch { setMessage('No s’ha pogut esborrar el diccionari.') }
  }

  const busy = phase === 'thinking'
  // "Start the check-in" said to the whole-app voice control, which waits while the questions run.
  useVoiceAction('interview', startInterview, Boolean(Recognition) && (phase === 'idle' || phase === 'review'))
  useTaskBusy('interview', phase === 'interview')
  const learnt = book?.entries.length ?? 0
  return (
    <section className="voice-notes voice-assistant" aria-labelledby="assistant-title">
      <h2 id="assistant-title">{t('Assistent de veu')}</h2>
      <p>{t('Revisa les propostes abans de desar. El navegador pot enviar àudio al servei de reconeixement de veu.')}</p>
      {Recognition && <div className="assistant-language">
        <label htmlFor="assistant-language">{t('Idioma')}</label>
        <Picker id="assistant-language" value={language} disabled={phase === 'listening' || phase === 'interview' || busy}
          onChange={event => setLanguage(event.target.value)}>
          {languages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Picker>
      </div>}
      {phase === 'interview' ? <div className="assistant-interview" aria-live="polite">
          <p className="assistant-step">{t('Pregunta')} {(asking?.index ?? 0) + 1} / {INTERVIEW_FIELDS.length}</p>
          <p className="assistant-question" lang={language}>{asking?.question}</p>
          <p className="assistant-transcript">{asking?.heard ? `«${asking.heard}»` : asking?.listening ? t('T’escolto…') : t('Escolta la pregunta…')}</p>
          <button type="button" className="diary-action voice-record" aria-disabled={!asking?.listening}
            onClick={() => interview.current?.finish?.()}>{t('He respost')}</button>
          <button type="button" className="diary-action assistant-free" onClick={stopInterview}>{t('Atura les preguntes')}</button>
        </div>
        : phase === 'listening'
        ? <button type="button" className="diary-action voice-record recording" onClick={() => recognition.current?.stop()}>
            {t('He acabat de parlar')}
          </button>
        : Recognition && <>
            <button type="button" className="diary-action voice-record" aria-disabled={busy}
              onClick={() => { if (!busy) startInterview() }}>
              {t('Fes-me les preguntes una a una')}
            </button>
            <button type="button" className="diary-action assistant-free" aria-disabled={busy}
              onClick={() => { if (!busy) listen() }}>
              {transcript ? t('Torna a parlar lliurement') : t('O explica-ho tot de cop')}
            </button>
          </>}
      {phase === 'listening' && <p aria-live="polite" className="assistant-transcript">{transcript || t('T’escolto…')}</p>}
      {(phase === 'idle' || phase === 'review' || phase === 'thinking') && <>
        <label htmlFor="assistant-text" className="assistant-text-label">{t('Escriu o corregeix el que has dit')}</label>
        <textarea id="assistant-text" value={transcript} maxLength={2000} rows={2} placeholder={t('Fatiga 6, estrès 4, he dormit 7 hores…')} disabled={busy}
          onChange={event => setTranscript(event.target.value)} />
        <button type="button" className="diary-action" aria-disabled={busy || !transcript.trim()}
          onClick={() => { if (!busy) read(transcript) }}>
          {phase === 'thinking' ? t('El model d’IA està llegint…') : t('Proposa les respostes')}
        </button>
      </>}
      <p role="status" className="voice-status">{t(message)}</p>

      <details className="assistant-extras">
        <summary>{t('Diccionari i model opcional')}</summary>
        <p>
          {learnt
            ? <>{t('Expressions apreses')} · {learnt} · <button type="button" className="text-button" disabled={busy} onClick={forget}>{t('Oblida-les')}</button></>
            : t('Quan corregeixis una proposta, l’assistent recordarà com ho dius (només en aquest dispositiu).')}
        </p>
        {model.state === 'absent' && <>
          <p>{t('El model interpreta el text al dispositiu. Descàrrega opcional d’1 GB, millor amb wifi.')}</p>
          <button type="button" className="diary-action" aria-disabled={busy} onClick={() => { if (!busy) download() }}>
            {t('Descarrega el model d’IA')}
          </button>
        </>}
        {model.state === 'downloading' && <>
          <label htmlFor="model-progress">{t('Descarregant el model d’IA…')} {Math.round(model.progress * 100)}%</label>
          <progress id="model-progress" max="1" value={model.progress} />
        </>}
        {(model.state === 'downloaded' || model.state === 'ready') && <p>
          {t('Model d’IA activat')} · <button type="button" className="text-button" aria-disabled={busy}
            onClick={() => { if (!busy) removeModel() }}>{t('Esborra’l')}</button>
        </p>}
        {model.state === 'unsupported' && <p>{t('Aquest navegador utilitza el diccionari i les paraules clau.')}</p>}
        {modelMessage && <p role="alert">{t(modelMessage)}</p>}
      </details>
    </section>
  )
}
