import { Icon } from '../Navigation.jsx'
import './forecast.css'
import { t, localized } from '../language.js'
import { useEffect, useState } from 'react'
import { trialMode } from '../database.js'
import { shiftDay } from '../calendar.js'
import { SCALES } from '../diary/answers.js'
import { MIN_PAIRS, PREDICTED_SYMPTOMS } from './baseline.js'
import { estimateSymptoms } from './model.js'
import { readPersonalBaseline } from './baselineStore.js'
import { useForecast } from './useForecast.js'
import { watchFields } from '../wearable/wearableData.js'
import SymptomAdvice from '../diary/SymptomAdvice.jsx'
import { MIN_CALIBRATION_PAIRS, MIN_DAYLIGHT_PAIRS } from './personal.js'
import ForecastExplanation from './ForecastExplanation.jsx'
import TomorrowPlan from '../plans/TomorrowPlan.jsx'

const sixLabels = {
  fatigue: 'Fatiga d’avui', stress: 'Estrès d’avui',
  ...Object.fromEntries(watchFields.map(field => [field.key, field.label])),
}
const pointsWithoutSign = localized(Intl.NumberFormat, { maximumFractionDigits: 1 })
const points = localized(Intl.NumberFormat, { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
const labels = {
  fatigue: 'Fatiga d’avui', recentFatigue: 'Fatiga dels tres dies anteriors',
  sleep: 'Son d’ahir a la nit', stress: 'Estrès d’avui', activity: 'Activitat d’avui',
  pain: 'Dolor d’avui', tingling: 'Formigueig d’avui', stiffness: 'Rigidesa d’avui',
  temperatureC: 'Temperatura', relativeHumidityPct: 'Humitat',
  surfacePressureHpa: 'Pressió atmosfèrica', maxSixHourChangeC: 'Canvi màxim de temperatura en 6 h',
}
const units = { temperatureC: ' °C', relativeHumidityPct: ' %', surfacePressureHpa: ' hPa', maxSixHourChangeC: ' °C' }
const symptomReasons = {
  'no-valid-pairs': 'Encara no hi ha parelles amb la resposta de símptomes.',
  'below-minimum-pairs': `Calen ${MIN_PAIRS} parelles de registres de dies consecutius.`,
  'single-label': 'Calen més dies amb i sense aquest símptoma.',
  'input-answers-missing': 'Completa alguna resposta del registre d’avui.',
}
const dateLabel = localized(Intl.DateTimeFormat, { dateStyle: 'long', timeZone: 'UTC' })
const percent = localized(Intl.NumberFormat, { style: 'percent' })
const decimal = localized(Intl.NumberFormat, { maximumFractionDigits: 1, minimumFractionDigits: 1 })

function factorValue({ key, value }) {
  if (units[key]) return decimal.format(value) + units[key]
  if (PREDICTED_SYMPTOMS.some(symptom => symptom.value === key)) return value ? t('sí') : t('no')
  return t(SCALES.find(scale => scale.key === key)?.options[value]) ?? decimal.format(value)
}

function Factors({ factors }) {
  if (!factors.length) return null
  return <ul className="prediction-factors">{factors.slice(0, 2).map(factor =>
    <li key={factor.key}>{t(labels[factor.key])} ({factorValue(factor)}{t(") · associació")} {factor.contribution > 0 ? t('a l’alça') : t('a la baixa')}</li>)}</ul>
}

function Overview({ estimate }) {
  const { tomorrow_fatigue: score, change_vs_today: change } = estimate
  const progress = (score - 1) / 9
  const angle = Math.PI * progress
  return <>
    <dl className="prediction-metrics gauge">
      <div>
        <dt><svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21">
          <path fill="#ffda91" d="M21 15A10 10 0 0 1 9 2a10 10 0 1 0 12 13M17 1l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"/>
        </svg>{t('Demà al vespre')}</dt>
        <dd>
          <svg viewBox="0 0 240 136" aria-hidden="true">
            <path d="M16 116a104 104 0 0 1 208 0" fill="none" stroke="#ffffff38" strokeWidth="13" strokeLinecap="round" />
            <path d="M16 116a104 104 0 0 1 208 0" fill="none" stroke="#ffcd73" strokeWidth="13" strokeLinecap="round"
              className="gauge-arc" pathLength="100" strokeDasharray="100" strokeDashoffset={100 * (1 - progress)} />
            {Array.from({ length: 10 }, (_, i) =>
              <path key={i} d="M33 116h5" transform={'rotate(' + i * 20 + ' 120 116)'}
                stroke="#ffffff90" strokeWidth="2" strokeLinecap="round" />)}
            <circle className="gauge-dot" cx={120 - 104 * Math.cos(angle)} cy={116 - 104 * Math.sin(angle)}
              r="9" fill="#fffbed" stroke="#eba940" strokeWidth="4" />
          </svg>
          <span><strong>{decimal.format(score)}</strong> / 10</span>
        </dd>
      </div>
      <div className="comparison">
        <dt>{t('Avui')} {pointsWithoutSign.format(score - change)} / 10</dt>
        <dd>{change === 0 ? t('Sense canvi') : points.format(change) + ' ' + t(Math.abs(change) === 1 ? 'punt' : 'punts')}</dd>
      </div>
    </dl>
    <div className="key-effects">
      <h2>{t('Què hi influeix més?')}</h2>
      <ForecastExplanation estimate={estimate} compact illustrated />
    </div>
    <p className="model-note">{t('Estimació experimental sense validació clínica.')}</p>
  </>
}

function Analysis({ estimate }) {
  const { tomorrow_fatigue, factors, reference, weatherFactors, baseFatigue, weatherChange, personal } = estimate
  return <section className="method">
    {estimate.savedScore != null && estimate.savedScore !== tomorrow_fatigue && <p>
      {t('Previsió en desar el registre')} · {decimal.format(estimate.savedScore)} / 10. {t('El valor actual reflecteix les darreres dades disponibles.')}
    </p>}
    <ForecastExplanation estimate={estimate} />
      <h2>{t("Com es calcula la puntuació?")}</h2>
      <p>{t('Una regressió lineal entrenada amb dades simulades combina sis mesures. El signe indica si cada factor suma o resta punts.')}</p>
      {weatherFactors
        ? <p>{t("Base de sis dades ·")} {decimal.format(baseFatigue)} / 10<br />
          {t("Ajust pel temps ·")} <strong>{points.format(weatherChange)} {t("punts")}</strong></p>
        : <p className="prediction-context">{t("Previsió amb sis dades. Sense ajust pel temps.")}</p>}
      <p className="prediction-context">
        {t('Ajust personal')} · {personal.count >= MIN_CALIBRATION_PAIRS
          ? <>{points.format(personal.bias)} {t(Math.abs(personal.bias) === 1 ? 'punt' : 'punts')} · {personal.count} {t('parelles de dies')}</>
          : <>{personal.count}/{MIN_CALIBRATION_PAIRS} {t('parelles de dies')} · {t('Encara sense ajust')}</>}
      </p>
      {Number.isFinite(personal.daylight) && <p className="prediction-context">
        {t(estimate.projected ? 'Hores de llum de demà' : 'Hores de llum')} · {decimal.format(personal.daylight)} h · {personal.daylightChange == null
          ? t('Encara sense ajust') : points.format(personal.daylightChange) + ' ' + t('punts')}
      </p>}
      {estimate.projected && <p>{t('Temps actual i previsió de les 18 h a parts iguals')} {estimate.projected.day}.
        {' '}{t('Ajust experimental sense validació clínica.')}</p>}
      <p>{t("El model parteix de")} {decimal.format(reference)} {t("punts. Les aportacions s’arrodoneixen per mostrar-les.")}</p>
      <dl className="result-list">{factors.map(({ key, contribution }) =>
        <div key={key}><dt>{t(sixLabels[key])}</dt><dd>{points.format(contribution)}</dd></div>)}</dl>
      {weatherFactors && <>
        <h3>{t("Ajust pel temps de la ciutat")}</h3>
        {estimate.projected && <p>{t('Ara → demà a les 18 h')}</p>}
        <dl className="result-list">{weatherFactors.map(({ key, value, contribution, forecastValue }) =>
          <div key={key}><dt>{t(labels[key])} · {factorValue({ key, value })}
            {forecastValue != null && ' → ' + factorValue({ key, value: forecastValue })}</dt>
            <dd>{points.format(contribution)}</dd></div>)}</dl>
        <p>{t("Sumem les quatre aportacions a la base abans d’arrodonir. El resultat es limita a 1–10.")}</p>
      </>}
      <p>{t('Abans de la personalització')} · {decimal.format(personal.before)} / 10</p>
      <h3>{t('Ajust personal')}</h3>
      <p>{t('Comparem les estimacions dels últims 90 dies amb la fatiga registrada l’endemà. Les escales antigues no compten.')}</p>
      <p>{t('A partir de set parelles, sumem les diferències entre la fatiga registrada i la prevista i dividim el total pel nombre de parelles més set. L’ajust es limita a un punt en cada sentit.')}</p>
      {Number.isFinite(personal.daylight) && <p>{t('Per estimar l’efecte de la llum calen dies amb durades diferents i almenys')}
        {' '}{MIN_DAYLIGHT_PAIRS} {t('parelles de dies')} · {personal.daylightCount} {t('disponibles')}</p>}
    <p>{t("Model entrenat amb dades simulades. Pot subestimar la fatiga alta. No té validació clínica.")}</p>
  </section>
}

function OtherSymptoms({ profile, today }) {
  const [data, setData] = useState(null)
  useEffect(() => {
    let active = true
    readPersonalBaseline(profile.personId).then(baseline => {
      if (active) setData({ profile, today, symptoms: estimateSymptoms(baseline) })
    }).catch(() => { if (active) setData({ profile, today, error: true }) })
    return () => { active = false }
  }, [profile, today])
  if (data?.profile !== profile || data.today !== today) return <p className="reading-status" role="status">{t('Carregant registres…')}</p>
  if (data.error) return <p>{t("No s’han pogut consultar els altres símptomes.")}</p>
  const weather = [...new Set(data.symptoms.flatMap(item => item.weatherFeatures ?? []))]
  return <>
    <SymptomDetails symptoms={data.symptoms} />
    {weather.length > 0 && <p className="prediction-context">
      {t("Temps utilitzat per als altres símptomes ·")} {weather.map(key => t(labels[key])).join(', ')}
    </p>}
  </>
}

function SymptomDetails({ symptoms }) {
  return <section className="prediction-symptoms">
    <ul className="prediction-symptom-list">
      {symptoms.map(({ key, probability, baselineRate, validPairCount, reason, factors }) => <li key={key}>
        <h3>{t(PREDICTED_SYMPTOMS.find(({ value }) => key === value).label)}</h3>
        {probability !== null ? <>
          <p><strong>{percent.format(probability)}</strong> {t("estimat ·")} {percent.format(baselineRate)} {t("al teu historial")}</p>
          <Factors factors={factors} />
        </> : <p>{t(symptomReasons[reason])}</p>}
        <p className="prediction-context">{validPairCount} {t("parelles de dies")}</p>
      </li>)}
    </ul>
  </section>
}

export default function Prediction({ profile, today, authorized, children, weatherUpdate }) {
  const current = useForecast(profile, today, authorized, weatherUpdate)
  const [loadSymptoms, setLoadSymptoms] = useState(false)
  if (trialMode) return null
  const estimate = current?.estimate
  const day = estimate?.targetDay ?? shiftDay(today, 1)
  return <section className="feature-card prediction" aria-labelledby="prediction-heading">
    <h1 id="prediction-heading" className="route-heading">{t("Previsió de fatiga")}</h1>
    <p><time dateTime={day}>{dateLabel.format(new Date(day + 'T12:00:00Z'))}</time></p>
    {estimate && <SymptomAdvice flags={estimate.flags} outlook={estimate.outlook} />}
    <div aria-live="polite" aria-busy={authorized && !current}>
      {!authorized ? <p><a href="#permisos">{t("Activa el diari de salut per calcular l’estimació.")}</a></p>
        : current?.error ? <p>{t("No s’ha pogut llegir el registre d’avui.")}</p>
        : !estimate ? <p className="reading-status">{t("Carregant registres…")}</p>
        : estimate.status === 'estimated' ? <Overview estimate={estimate} />
        : <p>{estimate.missing.length === 6 ? t('Cal un registre amb les sis dades d’avui.')
          : t('Falten dades · ') + estimate.missing.map(key => t(sixLabels[key])).join(', ')}
          {' '}<a href="#registre">{t("Completa el registre")}</a></p>}
    </div>
    {estimate?.projected && estimate.projected.day !== estimate.targetDay &&
      <p>{t('La data del diari és simulada. La previsió meteorològica correspon a demà al calendari real.')}</p>}
    {authorized && <details hidden={!current} className="prediction-details analysis-toggle">
      <summary><Icon name="history" size={20} />{t('Anàlisi i mètode')}</summary>
      {estimate?.status === 'estimated' && <Analysis estimate={estimate} />}
      {children}
      <a className="prediction-link" href="#historial">{t('Compara les previsions i explora els patrons')}</a>
      <details className="prediction-details" onToggle={event => {
        // Decrypt the full symptom history only when requested.
        if (event.currentTarget.open) setLoadSymptoms(true)
      }}>
        <summary>{t('Altres símptomes al vespre')}</summary>
        {loadSymptoms && <OtherSymptoms profile={profile} today={today} />}
      </details>
    </details>}
    {authorized && <details hidden={!current} className="prediction-details plan-toggle">
      <summary><Icon name="pen" size={20} />{t('Pla per a demà')}</summary>
      <TomorrowPlan key={profile.personId + day + (profile.demo?.generation ?? 0)}
        personId={profile.personId} day={day} />
    </details>}
  </section>
}
