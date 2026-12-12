import Picker from '../Picker.jsx'
import { useEffect, useRef, useState } from 'react'
import { language, t } from '../language.js'
import { ranges } from '../prediction/fatiguePredict.js'
import { watchFields } from '../wearable/wearableData.js'
import { SYMPTOMS } from './answers.js'
import { changes } from './symptomChanges.js'
import SymptomAdvice from './SymptomAdvice.jsx'

// Never fall back to a network voice for diary answers.
function useLocalVoice() {
  const [voice, setVoice] = useState(null)
  useEffect(() => {
    const synth = window.speechSynthesis
    if (!synth || !window.SpeechSynthesisUtterance) return
    const refresh = () => setVoice(synth.getVoices().find(item =>
      item.localService === true && item.lang.toLowerCase().split(/[-_]/)[0] === language))
    refresh()
    synth.addEventListener('voiceschanged', refresh)
    return () => synth.removeEventListener('voiceschanged', refresh)
  }, [language])
  return voice
}

export default function SwitchInput({ personal, answers, ratings, answer, toggleSymptom, noSymptoms, toggleChange }) {
  const control = useRef(null)
  const [step, setStep] = useState('start')
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const [seconds, setSeconds] = useState(3)
  const [read, setRead] = useState(false)
  const [voiceFailed, setVoiceFailed] = useState(false)
  const voice = useLocalVoice()
  const running = step !== 'start' && !paused
  const rating = ratings.find(row => row.key === step)
  const none = answers.symptoms?.length === 0
  const summary = ratings.map(({ key, title }) => t(title) + ' ' + (answers.six[key] ?? t('Sense resposta')))
  summary.push(none ? t('Cap símptoma') : SYMPTOMS.filter(row => answers.symptoms?.includes(row.value))
    .map(row => t(row.label)).join(', ') || t('Símptomes') + ' · ' + t('Sense resposta'))
  for (const key of answers.changes ?? []) summary.push(t(changes[key]))
  const watch = watchFields.map(({ key, label, unit }) =>
    t(label) + ' ' + (answers.six[key] == null ? t('Sense dades') : answers.six[key] + ' ' + t(unit)))

  function go(next) {
    setIndex(0)
    setStep(next)
    setPaused(false)
  }
  function chooseRating(value) {
    answer('six', { ...answers.six, [step]: value })
    go(step === 'fatigue' ? 'stress' : 'review')
  }

  let title = t('Registre amb un botó')
  const options = []
  function add(label, action) { options.push({ label, action }) }
  const review = () => go('review')
  if (step === 'start') {
    add(t('Inicia el recorregut'), () => go('fatigue'))
  } else if (rating) {
    const max = ranges[step][1]
    title = t(rating.title) + ' · 1–' + max
    for (let value = 1; value <= max; value++) add(String(value), () => chooseRating(value))
    add(t('Omet'), () => chooseRating(null))
    if (step === 'stress') add(t('Torna a la fatiga'), () => go('fatigue'))
  } else if (step === 'symptoms' || step === 'changes') {
    const symptoms = step === 'symptoms'
    title = symptoms ? t('Símptomes') : t('Canvis dels símptomes')
    const toggle = symptoms ? toggleSymptom : toggleChange
    const items = symptoms ? SYMPTOMS : Object.entries(changes).map(([value, label]) => ({ value, label }))
    if (symptoms) add((none ? '✓ ' : '') + t('Cap símptoma'), () => { noSymptoms(); review() })
    for (const { value, label } of items) {
      const selected = answers[step]?.includes(value)
      add((selected ? t('Treu') : t('Afegeix')) + ' · ' + t(label), () => { toggle(value); review() })
    }
    add(t('Revisa les respostes'), review)
  } else if (step === 'review') {
    title = t('Revisa les respostes')
    add(t('Continua per desar'), () => go('confirm'))
    add(t('Torna a la fatiga'), () => go('fatigue'))
    add(t('Estrès d’avui'), () => go('stress'))
    add(t('Símptomes'), () => go('symptoms'))
    add(t('Canvis dels símptomes'), () => go('changes'))
  } else {
    title = t('Vols desar el registre?')
    add(t('Confirma i desa'), () => {
      go('start')
      control.current.form.requestSubmit()
    })
    add(t('Revisa les respostes'), review)
  }
  if (step !== 'start') {
    add(t('Pausa'), () => setPaused(true))
    add(t('Finalitza sense desar'), () => go('start'))
  }
  const current = paused ? { label: t('Reprèn'), action: () => setPaused(false) } : options[index]
  const description = summary.join('. ') + '. ' + t(personal ? 'Mesures' : 'Rellotge simulat') + '. ' + watch.join('. ')
  const spoken = (index === 0 ? title + '. ' + (step === 'review' ? description + '. ' : '') : '') + current.label

  useEffect(() => {
    function pause() { setPaused(true) }
    if (!running) return
    window.addEventListener('blur', pause)
    document.addEventListener('visibilitychange', pause)
    return () => {
      window.removeEventListener('blur', pause)
      document.removeEventListener('visibilitychange', pause)
    }
  }, [running])

  useEffect(() => {
    if (!running) return
    let timer
    let active = true
    function schedule() {
      if (active) timer = window.setTimeout(() => setIndex((index + 1) % options.length), seconds * 1000)
    }
    const synth = window.speechSynthesis
    if (read && voice) {
      function fallback() {
        if (!active) return
        setRead(false)
        setVoiceFailed(true)
      }
      try {
        const phrase = new SpeechSynthesisUtterance(spoken)
        phrase.voice = voice
        phrase.lang = voice.lang
        phrase.onend = schedule
        phrase.onerror = fallback
        synth.speak(phrase)
      } catch {
        fallback()
      }
    } else schedule()
    return () => {
      active = false
      clearTimeout(timer)
      if (read && voice) synth.cancel()
    }
  }, [running, step, index, seconds, spoken, options.length, read, voice])

  function activate() {
    control.current.focus({ preventScroll: true })
    current.action()
  }
  function keyDown(event) {
    if (event.key === 'Escape') go('start')
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      if (!event.repeat) activate()
    }
    if (running && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault()
      const delta = event.key === 'ArrowLeft' ? -1 : 1
      setIndex((index + delta + options.length) % options.length)
    }
  }

  return <section className="feature-card switch-input" aria-label={t('Registre amb un botó')}>
    <p>{t('Prem Retorn, espai o toca el botó quan aparegui la resposta. Les fletxes canvien l’opció. Esc atura el recorregut i conserva els canvis al formulari.')}</p>
    <button className="switch-target" type="button" ref={control} onClick={activate} onKeyDown={keyDown}
      onBlur={() => { if (running) setPaused(true) }} aria-live={read && voice ? 'off' : 'polite'}>
      <span>{title}</span>{current.label}
    </button>
    {step !== 'start' && <>
      <p>{summary.join(' · ')}</p>
      <p>{t(personal ? 'Mesures' : 'Rellotge simulat')} · {watch.join(' · ')}</p>
      <SymptomAdvice flags={answers.changes} />
      <button type="button" onClick={() => go('start')}>{t('Finalitza sense desar')}</button>
    </>}
    <div className="feature-form">
      <label>{t('Temps per opció')}
        <Picker value={seconds} onChange={event => setSeconds(Number(event.target.value))}>
          {[1, 2, 3, 5, 8].map(n => <option key={n} value={n}>{n} s</option>)}
        </Picker>
      </label>
      {voice ? <label><input type="checkbox" checked={read}
        onChange={event => { setVoiceFailed(false); setRead(event.target.checked) }} />
        {t('Llegeix amb la veu local del dispositiu')}</label> :
        <small>{t('No hi ha cap veu local disponible per a aquest idioma.')}</small>}
      {voiceFailed && <small role="status">{t('No s’ha pogut llegir en veu alta. El recorregut continua en pantalla.')}</small>}
    </div>
  </section>
}
