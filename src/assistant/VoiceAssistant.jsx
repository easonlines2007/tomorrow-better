import { useEffect, useRef, useState } from 'react'
import { requestReading } from './suggestions.js'

const languages = [['ca-ES', 'Català'], ['es-ES', 'Castellano']]

function recognitionClass() {
  return globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition ?? null
}

export default function VoiceAssistant({ onSuggest, disabled }) {
  const Recognition = recognitionClass()
  const [phase, setPhase] = useState(Recognition ? 'idle' : 'review')
  const [language, setLanguage] = useState('ca-ES')
  const [transcript, setTranscript] = useState('')
  const [message, setMessage] = useState(Recognition ? '' : 'Aquest navegador no reconeix la veu. Pots escriure com et trobes.')
  const recognition = useRef(null)
  const mounted = useRef(true)

  useEffect(() => () => {
    mounted.current = false
    recognition.current?.abort()
  }, [])

  function listen() {
    const listener = new Recognition()
    listener.lang = language
    listener.continuous = true
    listener.interimResults = true
    let finalText = ''
    listener.onresult = event => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript
        if (event.results[i].isFinal) finalText += piece + ' '
        else interim += piece
      }
      setTranscript((finalText + interim).trim())
    }
    listener.onerror = event => {
      if (!mounted.current) return
      setMessage(event.error === 'not-allowed'
        ? 'Cal permetre el micròfon al navegador per parlar amb l’assistent.'
        : 'No s’ha pogut reconèixer la veu. Pots tornar-ho a provar o escriure.')
    }
    listener.onend = () => {
      recognition.current = null
      if (mounted.current) setPhase('review')
    }
    recognition.current = listener
    setTranscript('')
    setMessage('')
    setPhase('listening')
    listener.start()
  }

  async function read() {
    if (!transcript.trim()) return
    setPhase('reading')
    setMessage('')
    try {
      const suggestion = await requestReading(transcript)
      if (!mounted.current) return
      const count = Object.keys(suggestion.answers).length
      if (count) onSuggest(suggestion)
      setMessage(count
        ? `He proposat ${count} ${count === 1 ? 'resposta' : 'respostes'}. Revisa les marcades i prem «Desa el registre».`
        : 'No he trobat cap resposta clara. Pots dir-ho d’una altra manera o respondre a mà.')
      setPhase('review')
    } catch (cause) {
      if (!mounted.current) return
      setMessage(cause?.name === 'DataError'
        ? 'L’assistent no ha pogut entendre aquest text. Pots respondre a mà.'
        : 'L’assistent no està disponible ara mateix. Pots respondre a mà.')
      setPhase('review')
    }
  }

  const busy = disabled || phase === 'reading'
  return (
    <section className="voice-notes voice-assistant" aria-labelledby="assistant-title">
      <h2 id="assistant-title">Assistent de veu</h2>
      <p>Explica com et trobes avui: símptomes, cansament, com has dormit, l’estrès i l’activitat. Proposaré les respostes i tu les revises.</p>
      {Recognition && <div className="assistant-language">
        <label htmlFor="assistant-language">Idioma</label>
        <select id="assistant-language" value={language} disabled={phase === 'listening' || busy}
          onChange={event => setLanguage(event.target.value)}>
          {languages.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>}
      {phase === 'listening'
        ? <button type="button" className="diary-action voice-record recording" onClick={() => recognition.current?.stop()}>
            He acabat de parlar
          </button>
        : Recognition && <button type="button" className="diary-action voice-record" aria-disabled={busy}
            onClick={() => { if (!busy) listen() }}>
            {transcript ? 'Torna a parlar' : 'Parla i omple el registre'}
          </button>}
      {phase === 'listening' && <p aria-live="polite" className="assistant-transcript">{transcript || 'T’escolto…'}</p>}
      {(phase === 'review' || phase === 'reading') && <>
        <label htmlFor="assistant-text" className="assistant-text-label">El que has dit (pots corregir-ho)</label>
        <textarea id="assistant-text" value={transcript} maxLength={2000} rows={3} disabled={busy}
          onChange={event => setTranscript(event.target.value)} />
        <button type="button" className="diary-action" aria-disabled={busy || !transcript.trim()}
          onClick={() => { if (!busy) read() }}>
          {phase === 'reading' ? 'Llegint…' : 'Proposa les respostes'}
        </button>
      </>}
      <p role="status" className="diary-status">{message}</p>
    </section>
  )
}
