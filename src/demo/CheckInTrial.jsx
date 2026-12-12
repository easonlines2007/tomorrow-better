import { t, localized } from '../language.js'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { trialMode } from '../database.js'
import { SCALES } from '../diary/answers.js'
import { measureCheckIn, taskLevels } from './checkInTask.js'
import './trial.css'

export function useCheckInTrial(profiles, authorized, page) {
  const [attempt, setAttempt] = useState(null)
  const startedAt = useRef(null)
  const [result, setResult] = useState(null)
  const { active } = profiles

  useLayoutEffect(() => {
    if (!attempt || result) return
    if (!authorized || active?.personId !== attempt.personId ||
        active?.demo?.generation !== attempt.generation || document.hidden) {
      setResult({ interrupted: true })
      return
    }
    // Exclude scenario preparation. Include finding the check-in link on the real home page.
    if (startedAt.current === null && !page) startedAt.current = performance.now()
  }, [attempt, result, authorized, active, page])

  useEffect(() => {
    if (!attempt || result) return
    function interrupt() {
      if (document.hidden) setResult(previous => previous ?? { interrupted: true })
    }
    document.addEventListener('visibilitychange', interrupt)
    return () => document.removeEventListener('visibilitychange', interrupt)
  }, [attempt, result])

  if (!trialMode) return null

  async function start() {
    const next = await profiles.prepareTrial()
    if (!next) return
    const participant = next.profiles.find(item => item.personId === next.activePersonId)
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    startedAt.current = null
    setResult(null)
    setAttempt({ personId: participant.personId, generation: participant.demo.generation })
  }

  function finish(revision, firstSave) {
    if (result) return
    const outcome = firstSave && revision.revision === 1 && startedAt.current !== null && !document.hidden
      ? measureCheckIn(performance.now() - startedAt.current, revision.answers)
      : { interrupted: true }
    setResult(previous => previous ?? outcome)
  }

  return {
    intro: !attempt || result?.interrupted === true,
    start, finish, result,
    next: () => { setAttempt(null); setResult(null) },
  }
}

export function TrialCard({ trial, busy, error }) {
  return <section className="trial-card" aria-labelledby="trial-title">
    <p className="genre">{t("Prova de registre")}</p>
    <h1 id="trial-title">{t('Dia d’en Marc')}</h1>
    {trial.result?.interrupted && <p role="alert">{t("Prova interrompuda. No hi ha cap temps vàlid.")}</p>}
    <p>{t("Registra com es troba avui en Marc. Fes servir només les respostes de la fitxa.")}</p>
    <dl>
      <div><dt>{t("Símptomes")}</dt><dd>{t("Cap símptoma")}</dd></div>
      {SCALES.map(({ key, title, options }) =>
        <div key={key}><dt>{t(title)}</dt><dd>{t(options[taskLevels[key]])}</dd></div>)}
    </dl>
    <p>{t("El temps es compta des que apareix el quadern fins a la primera confirmació de desament.")}</p>
    <p className="trial-note">{t("En començar, restableixes en Marc de prova i actives només el seu diari en aquest navegador. Els perfils habituals es conserven.")}</p>
    {error && <p role="alert">{t(error)}</p>}
    <button className="diary-action" type="button" disabled={busy} onClick={trial.start}>
      {t("Activa el diari i comença")}
    </button>
    <a className="consent-back" href="./">{t("Surt de la prova")}</a>
  </section>
}

const seconds = localized(Intl.NumberFormat, { minimumFractionDigits: 3, maximumFractionDigits: 3 })

export function TrialResult({ trial }) {
  const { elapsedMs, matches, passed } = trial.result
  return <div className="trial-result">
    <p role="status">{t("Primer desament ·")} <strong>{seconds.format(elapsedMs / 1000)} s</strong><br />
      {!matches ? t('Les respostes no coincideixen amb la fitxa.')
        : passed ? t('Cinc respostes correctes en menys de 30\u00a0s.') : t('Cinc respostes correctes en 30\u00a0s o més.')}
    </p>
    <p>{t("Anota el resultat abans de sortir.")}</p>
    <button type="button" className="diary-action" onClick={trial.next}>{t("Nova prova")}</button>
  </div>
}
