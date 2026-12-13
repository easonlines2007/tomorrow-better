import { useEffect, useRef, useState } from 'react'
import { t } from '../language.js'
import { isConsentGranted } from '../consent/permissions.js'
import VoiceNotes from '../diary/VoiceNotes.jsx'
import VoiceAssistant from './VoiceAssistant.jsx'
import { inputKey, lessonAnswers } from './current.js'
import { learnFromCheckIn } from './phrasebookStore.js'
import { usePendingAction } from '../voice/voiceActions.js'
import './voice.css'

export function useVoiceDraft(profile, answers, setAnswers) {
  const [hints, setHints] = useState({})
  const [panel, setPanel] = useState(null)
  const draft = useRef(answers)
  const lesson = useRef(null)
  const manual = useRef(new Set())
  const allowed = isConsentGranted(profile, 'assistant')
  draft.current = answers

  useEffect(() => {
    if (!allowed) {
      lesson.current = null
      setHints({})
    }
  }, [allowed])

  useEffect(() => {
    function hide() { if (document.hidden) setPanel(null) }
    document.addEventListener('visibilitychange', hide)
    return () => document.removeEventListener('visibilitychange', hide)
  }, [])

  function edited(field, value) {
    const changed = field === 'six' ? Object.keys(value).filter(key => value[key] !== draft.current.six[key])
      .map(key => key === 'sleep' ? 'sleepHours' : key) : [field]
    for (const key of changed) {
      const current = field === 'six' ? value[inputKey(key)] : value
      if (current == null) manual.current.delete(key)
      else manual.current.add(key)
    }
    setHints(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !changed.includes(key))))
    draft.current = { ...draft.current, [field]: value }
    setAnswers(draft.current)
  }

  function suggest(suggestion, transcript, { onlyEmpty, fromInterview } = {}) {
    const before = draft.current
    const next = { ...before, six: { ...before.six } }
    const proposed = {}
    const quotes = {}
    for (const [field, value] of Object.entries(suggestion.answers)) {
      const key = inputKey(field)
      const target = key ? next.six : next
      // Never undo a manual edit, even if a recognizer or the model finishes late.
      if (manual.current.has(field) || (onlyEmpty && target[key ?? field] != null)) continue
      if (field === 'symptoms' && !value.length && next.changes?.length) continue
      target[key ?? field] = value
      proposed[field] = value
      quotes[field] = suggestion.evidence[field] ?? ''
    }
    if (fromInterview) lesson.current = null
    else if (!onlyEmpty) lesson.current = { transcript, before: lessonAnswers(before), suggested: proposed, native: true }
    else if (lesson.current) Object.assign(lesson.current.suggested, proposed)
    const count = Object.keys(proposed).length
    if (count) {
      draft.current = next
      setHints(previous => ({ ...previous, ...quotes }))
      setAnswers(next)
    }
    return count
  }

  function saved(current) {
    if (allowed && lesson.current) {
      learnFromCheckIn(profile.personId, { ...lesson.current, saved: lessonAnswers(current) }).catch(() => {})
    }
    lesson.current = null
    manual.current.clear()
    setPanel(null)
    setHints({})
  }
  return { allowed, hints, panel, setPanel, suggest, edited, saved, forget: () => { lesson.current = null } }
}

export function Hint({ quote }) {
  return quote !== undefined && <span className="suggestion-hint">{t('Proposta de l’assistent')}{quote && ' · «' + quote + '»'}</span>
}

export default function DiaryVoice({ voice, profile, day, consent, onRecording }) {
  const { allowed, panel, setPanel, suggest, forget } = voice
  // "Start the check-in" / "record a note" said to the whole-app voice control
  // open the right panel; its component then starts the task.
  usePendingAction('interview', () => setPanel('assistant'), allowed)
  usePendingAction('voice-note', () => setPanel('notes'))
  return <div className="voice-tools">
    <div className="voice-options">
      {['assistant', 'notes'].map(key => <button key={key} type="button" aria-expanded={panel === key}
        onClick={() => setPanel(panel === key ? null : key)}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
          {key === 'assistant' ? <path d="M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4" /> :
            <><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/></>}
        </svg>
        {t(key === 'assistant' ? 'Assistent de veu' : 'Nota de veu')}
      </button>)}
    </div>
    {panel === 'assistant' && (allowed
      ? <VoiceAssistant personId={profile.personId} onSuggest={suggest} onForget={forget} />
      : <section className="voice-notes">
          <h2>{t('Omple el registre parlant o escrivint')}</h2>
          <p>{t('El navegador pot enviar àudio al servei de reconeixement de veu. El text es processa aquí. Les correccions es recorden en aquest dispositiu fins que esborris el diccionari o retiris el permís.')}</p>
          <button type="button" className="diary-action" disabled={consent.busy} onClick={consent.enable}>{t('Activa l’assistent')}</button>
          {consent.error && <p role="alert">{t(consent.error)}</p>}
        </section>)}
    {panel === 'notes' && <VoiceNotes profile={profile} day={day} onRecording={onRecording} />}
  </div>
}
