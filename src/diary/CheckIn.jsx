import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { madridCalendarDay, profileInstant } from '../calendar.js'
import { EMPTY_ANSWERS, SCALES, SYMPTOMS } from './answers.js'
import { getDiaryDay, saveDiaryDay } from './diaryStore.js'
import VoiceNotes from './VoiceNotes.jsx'
import VoiceAssistant from '../assistant/VoiceAssistant.jsx'
import { learnFromCheckIn } from '../assistant/phrasebookStore.js'
import { isConsentGranted } from '../consent/permissions.js'
import './checkIn.css'

const timeFormat = new Intl.DateTimeFormat('ca-ES', { timeZone: 'Europe/Madrid', timeStyle: 'short' })
const dayFormat = new Intl.DateTimeFormat('ca-ES', { timeZone: 'UTC', day: 'numeric', month: 'long' })

function Choice({ type, name, checked, onChange, children }) {
  return (
    <label className="diary-choice">
      <input type={type} name={name} checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  )
}

function Question({ field, title, value, onOmit, suggestion, children }) {
  const group = useRef(null)
  function omit() {
    // The omit button disappears. Keep keyboard navigation in the same question.
    group.current.querySelector('input').focus()
    onOmit()
  }
  return (
    <fieldset ref={group} className={`diary-question${suggestion !== undefined ? ' suggested' : ''}`}
      aria-labelledby={`question-${field}`}
      aria-describedby={[field === 'fatigue' && 'fatigue-range', suggestion !== undefined && `suggestion-${field}`]
        .filter(Boolean).join(' ') || undefined}>
      <div className="question-heading">
        <strong id={`question-${field}`}>{title}</strong>
        {value !== null
          ? <button type="button" className="omit-answer" aria-label={`Omet ${title}`} onClick={omit}>Omet</button>
          : <small>Sense resposta</small>}
      </div>
      {suggestion !== undefined && <p className="suggestion-hint" id={`suggestion-${field}`}>
        Proposta de l’assistent{suggestion && <> · «{suggestion}»</>}
      </p>}
      {children}
    </fieldset>
  )
}

function errorText(cause) {
  switch (cause?.name) {
    case 'DayChangedError': return 'Ha començat un altre dia. Carrega el registre d’avui per continuar.'
    case 'ConflictError': return 'El registre ha canviat en una altra pestanya. Carrega la darrera versió abans de continuar.'
    case 'NotAllowedError': return 'Cal autoritzar el diari de salut per accedir al registre.'
    case 'InvalidStateError': return 'El perfil actiu ha canviat. Torna al quadern per continuar.'
    default: return 'No s’ha pogut accedir al registre. Torna-ho a provar.'
  }
}

function DiaryForm({ profile, onSaved, onReload, onReceipt, feedback }) {
  const { personId, demo } = profile
  const [day] = useState(() => madridCalendarDay(profileInstant(profile)))
  const [latest, setLatest] = useState(null)
  const [answers, setAnswers] = useState(EMPTY_ANSWERS)
  const [phase, setPhase] = useState('loading')
  const [message, setMessage] = useState('')
  const [suggested, setSuggested] = useState({})
  const [bookVersion, setBookVersion] = useState(0)
  const answersRef = useRef(answers)
  answersRef.current = answers
  const assisted = useRef(null)
  const mounted = useRef(false)
  const saving = useRef(false)
  const receipt = useRef(null)
  const pendingReceipt = useRef(null)
  const hasFeedback = Boolean(feedback)

  useLayoutEffect(() => {
    if (pendingReceipt.current && latest === pendingReceipt.current.revision) {
      // A save button at the bottom edge can otherwise leave confirmation off-screen.
      receipt.current.scrollIntoView({ block: 'nearest' })
      onReceipt?.(latest, pendingReceipt.current.firstSave)
      pendingReceipt.current = null
    }
  }, [latest, onReceipt])

  useLayoutEffect(() => {
    if (hasFeedback) receipt.current?.scrollIntoView({ block: 'nearest' })
  }, [hasFeedback])

  useEffect(() => {
    mounted.current = true
    let active = true
    getDiaryDay(personId, day).then(record => {
      if (!active) return
      const current = record?.revisions.at(-1) ?? null
      setLatest(current)
      setAnswers(current?.answers ?? EMPTY_ANSWERS)
      setPhase('ready')
    }).catch(cause => {
      if (!active) return
      setMessage(errorText(cause))
      setPhase('unavailable')
    })
    return () => { active = false; mounted.current = false }
  }, [personId, day])

  useEffect(() => {
    function checkDay() {
      if (!demo && !document.hidden && madridCalendarDay(Date.now()) !== day) {
        setMessage(errorText({ name: 'DayChangedError' }))
        setPhase('reload')
      }
    }
    const timer = window.setInterval(checkDay, 60_000)
    window.addEventListener('focus', checkDay)
    document.addEventListener('visibilitychange', checkDay)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', checkDay)
      document.removeEventListener('visibilitychange', checkDay)
    }
  }, [day, demo])

  function answer(field, value) {
    setAnswers(previous => ({ ...previous, [field]: value }))
    // Once the patient touches an answer it is theirs, not the assistant's.
    setSuggested(({ [field]: _, ...rest }) => rest)
    setMessage('')
  }

  // Suggestions only fill the form; nothing is stored until the patient saves.
  // With onlyEmpty (the slower on-device model) answers already there stay.
  function suggest({ answers: proposed, evidence }, transcript, { onlyEmpty = false, fromInterview = false } = {}) {
    const current = answersRef.current
    const fields = Object.keys(proposed).filter(field => !onlyEmpty || current[field] === null)
    if (!fields.length) return 0
    const picked = Object.fromEntries(fields.map(field => [field, proposed[field]]))
    // Remembered so that, after saving, the assistant can learn from the patient's corrections.
    // Short interview replies ("3") teach nothing, but count as the assistant's, not the patient's.
    if (fromInterview) {
      if (assisted.current) assisted.current = { ...assisted.current, suggested: { ...assisted.current.suggested, ...picked } }
    } else {
      assisted.current = {
        transcript,
        before: assisted.current?.before ?? current,
        suggested: { ...assisted.current?.suggested, ...picked },
      }
    }
    answersRef.current = { ...current, ...picked }
    setAnswers(previous => ({ ...previous, ...picked }))
    setSuggested(previous => ({ ...previous, ...Object.fromEntries(fields.map(field => [field, evidence[field] ?? ''])) }))
    setMessage('')
    return fields.length
  }

  function toggleSymptom(value) {
    const selected = answers.symptoms ?? []
    const next = selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value]
    answer('symptoms', next.length ? next : null)
  }

  async function save(event) {
    event.preventDefault()
    if (saving.current || phase !== 'ready') return
    saving.current = true
    setPhase('saving')
    setMessage('')
    try {
      const record = await saveDiaryDay(personId, day, answers, latest?.revision ?? 0, demo?.generation ?? 0)
      if (!mounted.current) return
      const current = record.revisions.at(-1)
      pendingReceipt.current = { revision: current, firstSave: latest === null }
      setLatest(current)
      setAnswers(current.answers)
      setSuggested({})
      setPhase('ready')
      onSaved()
      if (assisted.current) {
        const session = { ...assisted.current, saved: current.answers }
        assisted.current = null
        // Learning is a bonus: a failure here never affects the saved record.
        learnFromCheckIn(personId, session)
          .then(learnt => { if (learnt && mounted.current) setBookVersion(n => n + 1) })
          .catch(() => {})
      }
    } catch (cause) {
      if (!mounted.current) return
      setMessage(errorText(cause))
      if (['InvalidStateError', 'NotAllowedError'].includes(cause?.name)) setPhase('unavailable')
      else if (['ConflictError', 'DayChangedError'].includes(cause?.name)) setPhase('reload')
      else setPhase('ready')
    } finally {
      saving.current = false
    }
  }

  if (phase === 'loading') return <p role="status">Carregant el registre…</p>
  if (phase === 'unavailable') return (
    <div><p role="alert">{message}</p><button className="diary-action" type="button" onClick={onReload}>Torna-ho a provar</button></div>
  )

  return (
    <form className="diary-form" onSubmit={save}>
      <p className="diary-date"><time dateTime={day}>{dayFormat.format(new Date(day + 'T12:00:00Z'))}</time> · Pots ometre qualsevol resposta.</p>
      {isConsentGranted(profile, 'assistant')
        ? <VoiceAssistant personId={personId} onSuggest={suggest} disabled={phase !== 'ready'} bookVersion={bookVersion} />
        : <p className="diary-date">Vols omplir-lo parlant? Activa l’<a href="#permisos">assistent de veu</a>.</p>}
      <VoiceNotes profile={profile} day={day} />
      <fieldset className="diary-fields" disabled={phase !== 'ready'} aria-label="Respostes d’avui">
        <Question field="symptoms" title="Símptomes" value={answers.symptoms} suggestion={suggested.symptoms}
          onOmit={() => answer('symptoms', null)}>
          <div className="diary-choices symptom-choices">
            <Choice type="checkbox" checked={answers.symptoms?.length === 0}
              onChange={() => answer('symptoms', answers.symptoms?.length === 0 ? null : [])}>Cap símptoma</Choice>
            {SYMPTOMS.map(({ value, label }) => (
              <Choice key={value} type="checkbox" checked={answers.symptoms?.includes(value) ?? false}
                onChange={() => toggleSymptom(value)}>{label}</Choice>
            ))}
          </div>
        </Question>
        {SCALES.map(({ key, title, options }) => (
          <Question key={key} field={key} title={title} value={answers[key]} suggestion={suggested[key]}
            onOmit={() => answer(key, null)}>
            <div className={`diary-choices scale-choices ${key === 'fatigue' ? 'numeric-choices' : ''}`}>
              {options.map((label, index) => (
                <Choice key={label} type="radio" name={key} checked={answers[key] === index}
                  onChange={() => answer(key, index)}>{label}</Choice>
              ))}
            </div>
            {key === 'fatigue' && <p className="fatigue-range" id="fatigue-range"><span>0 · Gens</span> <span>4 · Molta</span></p>}
          </Question>
        ))}
      </fieldset>
      {message && <p role="alert" className="diary-error">{message}</p>}
      {phase === 'reload'
        ? <button className="diary-action" type="button" onClick={onReload}>Carrega el registre actual</button>
        : <button className="diary-action" type="submit" aria-disabled={phase === 'saving'}>Desa el registre</button>}
      <div ref={receipt} className="diary-receipt">
        <p role="status" className="diary-status">
          {phase === 'saving' ? 'Desant…' : latest && (answers === latest.answers
            ? <>Registre desat · revisió {latest.revision} · <time dateTime={latest.savedAt}>{timeFormat.format(new Date(latest.savedAt))}</time></>
            : 'Canvis pendents de desar.')}
        </p>
        {feedback}
      </div>
      {latest && answers === latest.answers && <a className="consent-back" href="#previsio">Veure la previsió</a>}
    </form>
  )
}

export default function CheckIn({ profile, authorized, onSaved, onReceipt, feedback }) {
  const [attempt, setAttempt] = useState(0)
  return (
    <section className="check-in" aria-labelledby="check-in-title">
      <a className="consent-back" href="#"><span aria-hidden="true">←</span> Torna al quadern</a>
      <header className="check-in-heading">
        <p className="genre">{profile.name}</p>
        <h1 id="check-in-title">Registre d’avui</h1>
      </header>
      {authorized
        ? <DiaryForm key={attempt} profile={profile} onSaved={onSaved} onReceipt={onReceipt}
            feedback={feedback} onReload={() => setAttempt(n => n + 1)} />
        : <div className="diary-locked">
            <p>Per registrar com et trobes, activa el permís del diari de salut per a aquest perfil.</p>
            <a className="consent-back" href="#permisos">Permisos i dades</a>
          </div>}
    </section>
  )
}
