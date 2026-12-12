import { t, localized } from '../language.js'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { madridCalendarDay, profileInstant } from '../calendar.js'
import { EMPTY_ANSWERS, SCALES, SYMPTOMS } from './answers.js'
import { getDiaryDay, saveDiaryDay } from './diaryStore.js'
import { trialMode } from '../database.js'
import { mockWearable, watchFields } from '../wearable/wearableData.js'
import { Icon } from '../Navigation.jsx'
import SwitchInput from './SwitchInput.jsx'
import SymptomAdvice from './SymptomAdvice.jsx'
import { changes } from './symptomChanges.js'
import { ranges } from '../prediction/fatiguePredict.js'
import './checkIn.css'
import DiaryVoice, { Hint, useVoiceDraft } from '../assistant/DiaryVoice.jsx'

const ratings = [
  { key: 'fatigue', title: 'Fatiga', low: 'Gens', high: 'Molta' },
  { key: 'stress', title: 'Estrès d’avui', low: 'Gens', high: 'Molt' },
]

function DailyInputs({ inputs, hints, onEdit }) {
  return <div className="daily-ratings">
    {ratings.map(({ key, title, low, high }) => {
      const max = ranges[key][1]
      return <Question key={key} field={key} title={title} quote={hints[key]} value={inputs[key]} onOmit={() => onEdit(key, null)}>
        <div className="diary-choices rating-grid">
          {Array.from({ length: max }, (_, i) => i + 1).map(value =>
            <Choice key={value} type="radio" name={key} checked={inputs[key] === value}
              onChange={() => onEdit(key, value)}>{value}</Choice>)}
        </div>
        <p className="fatigue-range" id={key + '-range'}><span>1 · {t(low)}</span> <span>{max} · {t(high)}</span></p>
      </Question>
    })}
  </div>
}

function WatchFields({ inputs, onEdit, personal, hints }) {
  const details = useRef(null)
  const quote = key => hints[key === 'sleep' ? 'sleepHours' : key]
  useLayoutEffect(() => {
    for (const { key } of watchFields) {
      if (quote(key) === undefined) continue
      details.current.open = true
      details.current.querySelector('[name="' + key + '"]').value = inputs[key]
    }
  }, [hints])
  return (
    <details className="watch-inputs" ref={details}>
      <summary><Icon name="watch" size={20} />{t(personal ? 'Son, pols, passos i temperatura' : 'Rellotge simulat')}</summary>
      <p>{t('Aquestes quatre dades, la fatiga i l’estrès permeten calcular la previsió.')}</p>
      <div>{watchFields.map(({ key, label, unit }) =>
        <label key={key}>{t(label)} ({t(unit)})
          <Hint quote={quote(key)} />
          <input name={key} type="number" step={key === 'steps' ? 1 : 'any'} min={ranges[key][0]} max={ranges[key][1]}
            defaultValue={inputs[key] ?? ''} onChange={event => onEdit(key, event.target.value === '' ? null : event.target.valueAsNumber)} />
        </label>)}</div>
    </details>
  )
}

const timeFormat = localized(Intl.DateTimeFormat, { timeZone: 'Europe/Madrid', timeStyle: 'short' })
const dayFormat = localized(Intl.DateTimeFormat, { timeZone: 'UTC', day: 'numeric', month: 'long' })

function Choice({ type, name, checked, onChange, children }) {
  return (
    <label className="diary-choice">
      <input type={type} name={name} checked={checked} onChange={onChange} />
      <span>{children}</span>
    </label>
  )
}

function Question({ field, title, quote, value, onOmit, children }) {
  const group = useRef(null)
  const rating = !trialMode && (field === 'fatigue' || field === 'stress')
  const icon = rating || (!trialMode && field === 'symptoms')
  function omit() {
    // The omit button disappears. Keep keyboard navigation in the same question.
    group.current.querySelector('input').focus()
    onOmit()
  }
  return (
    <fieldset ref={group} className="diary-question" aria-labelledby={`question-${field}`}
      aria-describedby={field === 'fatigue' || rating ? field + '-range' : undefined}>
      <div className="question-heading">
        <div className="question-label">
          {icon && <span className={'question-icon ' + field}><Icon name={field} size={19} /></span>}
          <strong id={`question-${field}`}>{t(title)}</strong>
          {rating && value != null && <span className="rating-value" aria-hidden="true">{value} / {ranges[field][1]}</span>}
          {!trialMode && field === 'symptoms' && <small>{t('Selecció múltiple')}</small>}
        </div>
        {value !== null
          ? <button type="button" className="omit-answer" aria-label={`${t('Omet')} ${t(title)}`} onClick={omit}>{t("Omet")}</button>
          : <small>{t("Sense resposta")}</small>}
      </div>
      <Hint quote={quote} />
      {children}
    </fieldset>
  )
}

function errorText(cause) {
  switch (cause?.name) {
    case 'DayChangedError': return t('Ha començat un altre dia. Carrega el registre d’avui per continuar.')
    case 'ConflictError': return t('El registre ha canviat en una altra pestanya. Carrega la darrera versió abans de continuar.')
    case 'NotAllowedError': return t('Cal autoritzar el diari de salut per accedir al registre.')
    case 'InvalidStateError': return t('El perfil actiu ha canviat. Torna al quadern per continuar.')
    default: return t('No s’ha pogut accedir al registre. Torna-ho a provar.')
  }
}

function DiaryForm({ day, profile, consent, assisted, onSaved, onReload, onReceipt, feedback }) {
  const { personId, demo } = profile
  const [latest, setLatest] = useState(null)
  const [answers, setAnswers] = useState(EMPTY_ANSWERS)
  const voice = useVoiceDraft(profile, answers, setAnswers)
  const [recording, setRecording] = useState(false)
  const [phase, setPhase] = useState('loading')
  const [message, setMessage] = useState('')
  const mounted = useRef(false)
  const saving = useRef(false)
  const receipt = useRef(null)
  const pendingReceipt = useRef(null)
  const hasFeedback = Boolean(feedback)

  useLayoutEffect(() => {
    if (pendingReceipt.current && latest === pendingReceipt.current.revision) {
      // A save button at the bottom edge can otherwise leave confirmation off-screen.
      if (assisted) receipt.current.focus({ preventScroll: true })
      receipt.current.scrollIntoView({ block: 'nearest' })
      onReceipt?.(latest, pendingReceipt.current.firstSave)
      pendingReceipt.current = null
    }
  }, [latest, onReceipt, assisted])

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
      const saved = current?.answers ?? EMPTY_ANSWERS
      setAnswers(trialMode || saved.six ? saved : {
        ...saved, six: { fatigue: null, stress: null, ...(profile.personal ? { sleep: null, pulse: null, steps: null, skin: null } : mockWearable(profile)) },
      })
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
    voice.edited(field, value)
    setMessage('')
  }

  function toggleSymptom(value) {
    const selected = answers.symptoms ?? []
    const next = selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value]
    answer('symptoms', next.length ? next : null)
  }

  function toggleChange(key) {
    const before = answers.changes ?? []
    answer('changes', before.includes(key) ? before.filter(item => item !== key) : [...before, key])
    if (answers.symptoms?.length === 0) answer('symptoms', null)
  }

  function noSymptoms() {
    answer('symptoms', answers.symptoms?.length === 0 ? null : [])
    answer('changes', [])
  }

  async function save(event) {
    event.preventDefault()
    if (recording || saving.current || phase !== 'ready') return
    saving.current = true
    setPhase('saving')
    setMessage('')
    try {
      const record = await saveDiaryDay(personId, day, answers, latest?.revision ?? 0, demo?.generation ?? 0)
      if (!mounted.current) return
      const current = record.revisions.at(-1)
      pendingReceipt.current = { revision: current, firstSave: latest === null }
      setLatest(current)
      voice.saved(current.answers)
      setAnswers(current.answers)
      setPhase('ready')
      onSaved()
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

  if (phase === 'loading') return <p className="reading-status" role="status">{t("Carregant el registre…")}</p>
  if (phase === 'unavailable') return (
    <div><p role="alert">{t(message)}</p><button className="diary-action" type="button" onClick={onReload}>{t("Torna-ho a provar")}</button></div>
  )

  return (
    <form className="diary-form" onSubmit={save}>
      {!trialMode && phase === 'ready' && <DiaryVoice voice={voice} profile={profile} day={day} consent={consent} onRecording={setRecording} />}
      {assisted && phase === 'ready' && <SwitchInput personal={profile.personal} answers={answers} ratings={ratings}
        answer={answer} toggleSymptom={toggleSymptom} noSymptoms={noSymptoms} toggleChange={toggleChange} />}
      <fieldset className="diary-fields" disabled={phase !== 'ready'} aria-label={t("Respostes d’avui")}>
        {!trialMode && <DailyInputs hints={voice.hints} inputs={answers.six} onEdit={(key, value) =>
          answer('six', { ...answers.six, [key]: value })} />}
        <Question field="symptoms" quote={voice.hints.symptoms} title={t("Símptomes")} value={answers.symptoms} onOmit={() => answer('symptoms', null)}>
          <div className="diary-choices symptom-choices">
            <Choice type="checkbox" checked={answers.symptoms?.length === 0}
              onChange={noSymptoms}>{t("Cap símptoma")}</Choice>
            {SYMPTOMS.map(({ value, label }) => (
              <Choice key={value} type="checkbox" checked={answers.symptoms?.includes(value) ?? false}
                onChange={() => toggleSymptom(value)}>{t(label)}</Choice>
            ))}
          </div>
        </Question>
        {!trialMode && answers.symptoms?.length !== 0 && <>
          <details className="changes-input">
            <summary><Icon name="changes" size={20} />{t('Canvis dels símptomes (opcional)')}{answers.changes?.length ? ' · ' + answers.changes.length : ''}</summary>
            <div className="diary-choices">{Object.entries(changes).map(([key, text]) =>
              <Choice key={key} type="checkbox" checked={answers.changes?.includes(key) ?? false}
                onChange={() => toggleChange(key)}>{t(text)}</Choice>)}</div>
          </details>
          <SymptomAdvice flags={answers.changes} />
        </>}
        {!trialMode && latest && !latest.answers.six &&
          <p>{t("El registre anterior té una altra escala. Torna a valorar la fatiga i l’estrès per obtenir la previsió.")}</p>}
        {!trialMode && <WatchFields hints={voice.hints} personal={profile.personal} inputs={answers.six} onEdit={(key, value) =>
          answer('six', { ...answers.six, [key]: value })} />}
        {SCALES.filter(({ key }) => trialMode || (['sleep', 'activity'].includes(key) && answers[key] != null)).map(({ key, title, options }) => (
          <Question key={key} field={key} title={title} quote={voice.hints[key]} value={answers[key]} onOmit={() => answer(key, null)}>
            <div className={`diary-choices scale-choices ${key === 'fatigue' ? 'numeric-choices' : ''}`}>
              {options.map((label, index) => (
                <Choice key={label} type="radio" name={key} checked={answers[key] === index}
                  onChange={() => answer(key, index)}>{t(label)}</Choice>
              ))}
            </div>
            {key === 'fatigue' && <p className="fatigue-range" id="fatigue-range"><span>{t("0 · Gens")}</span> <span>{t("4 · Molta")}</span></p>}
          </Question>
        ))}
      </fieldset>
      {message && <p role="alert" className="diary-error">{t(message)}</p>}
      {phase === 'reload'
        ? <button className="diary-action" type="button" onClick={onReload}>{t("Carrega el registre actual")}</button>
        : <button className="diary-action" type="submit" disabled={recording} aria-disabled={phase === 'saving'}>
            {!trialMode && <Icon name="check" size={20} />}{t("Desa el registre")}
          </button>}
      <div ref={receipt} className="diary-receipt" tabIndex={assisted ? -1 : undefined}>
        <p role="status" className="diary-status">
          {phase === 'saving' ? t('Desant…') : latest && (answers === latest.answers
            ? <>{t("Registre desat · revisió")} {latest.revision} · <time dateTime={latest.savedAt}>{timeFormat.format(new Date(latest.savedAt))}</time></>
            : t('Canvis pendents de desar.'))}
        </p>
        {feedback}
      </div>
      {!trialMode && latest && answers === latest.answers && <a className="consent-back" href="#previsio">{t("Veure la previsió")}<Icon name="arrow" size={17} /></a>}
    </form>
  )
}

export default function CheckIn({ profile, consent, assisted, authorized, onSaved, onReceipt, feedback }) {
  const [{ day, attempt }, setEntry] = useState(() => ({ day: madridCalendarDay(profileInstant(profile)), attempt: 0 }))
  function reload() {
    setEntry({ day: madridCalendarDay(profileInstant(profile)), attempt: attempt + 1 })
  }
  return (
    <section className="check-in" aria-labelledby="check-in-title">
      {trialMode && <a className="consent-back" href="#">{t("Torna al quadern")}</a>}
      <header className="check-in-heading">
        <h1 id="check-in-title">{t("Registre d’avui")}</h1>
        {authorized && <p className="diary-date">
          {!trialMode && <Icon name="calendar" size={17} />}
          <time dateTime={day}>{dayFormat.format(new Date(day + 'T12:00:00Z'))}</time>
          {trialMode && ' ' + t("· Pots ometre qualsevol resposta.")}
        </p>}
      </header>
      {authorized
        ? <DiaryForm day={day} consent={consent} assisted={assisted} key={attempt} profile={profile} onSaved={onSaved} onReceipt={onReceipt}
            feedback={feedback} onReload={reload} />
        : <div className="diary-locked">
            <p>{t("Per registrar com et trobes, activa el permís del diari de salut per a aquest perfil.")}</p>
            <a className="consent-back" href="#permisos">{t("Permisos i dades")}</a>
          </div>}
    </section>
  )
}
