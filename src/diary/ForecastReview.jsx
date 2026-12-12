import { t, localized } from '../language.js'
import { accuracy, associations, pairedEntries } from '../prediction/review.js'
import { isConsentGranted } from '../consent/permissions.js'
import { DEMO_DAY } from '../demo/scenarios.js'
import { trialMode } from '../database.js'

const number = localized(Intl.NumberFormat, { maximumFractionDigits: 2 })
const fields = {
  sleep: ['Son d’ahir a la nit', 'h'], stress: ['Estrès d’avui', '/5'], pulse: ['Pols en repòs', 'bpm'],
  steps: ['Passos d’avui', 'passos'], skin: ['Canvi de temperatura al canell', '°C'],
  temperatureC: ['Temperatura', '°C'], relativeHumidityPct: ['Humitat', '%'],
  surfacePressureHpa: ['Pressió atmosfèrica', 'hPa'], daylightHours: ['Hores de llum', 'h'],
  maxSixHourChangeC: ['Canvi màxim de temperatura en 6 h', '°C'],
}

export default function ForecastReview({ records, profile, today, first, advance, busy }) {
  const rows = pairedEntries(records.filter(row => row.personId === profile.personId))
  const period = rows.filter(row => row.targetDay >= first && row.targetDay <= today)
  const comparisons = period.filter(row => row.forecast).reverse()
  const pending = rows.find(row => row.day === today)?.forecast
  const metrics = accuracy(comparisons)
  const patterns = associations(period, isConsentGranted(profile, 'weather'))
  if (!rows.length) return null
  return <section className="fatigue-chart forecast-review">
    <h2>{t('Previsió i resultat')}</h2>

    {pending && <p><strong>{pending.targetDay} · {number.format(pending.predicted)}/10</strong> · {t('Pendent de registre')}</p>}
    {pending && !trialMode && (profile.demo?.scenarioId === 'nora' || profile.demo?.presentation) && today === DEMO_DAY &&
      <button className="primary-link" disabled={busy} onClick={advance}>{t('Simula l’endemà')}</button>}
    {comparisons.some(row => row.targetDay === today && row.actual == null) &&
      <a className="consent-back" href="#registre">{t('Registra la fatiga d’avui')}</a>}
    {metrics && <p>{t('Error absolut mitjà')} · <strong>{number.format(metrics.mae)}</strong> / 10
      <br />{t('Repetint el valor del dia anterior')} · {number.format(metrics.baselineMae)} / 10
      <br />{t('Previsions comparades')} · {metrics.count}</p>}
    {comparisons.length > 0 && <details>
      <summary>{t('Comparació per data')}</summary>
      <p>{t('Es compara l’última previsió desada en registrar el dia amb la fatiga de l’endemà. Les actualitzacions del temps no la modifiquen.')}</p>
      <dl>{comparisons.map(({ targetDay, forecast, actual, error }) => <div key={targetDay}>
        <dt>{targetDay}</dt>
        <dd>{t('Previsió')} {number.format(forecast.predicted)} · {actual == null
          ? t('Sense resposta') : <>{t('Registre')} {number.format(actual)} · {t('Error absolut')} {number.format(Math.abs(error))}</>}</dd>
      </div>)}</dl>
    </details>}
    {!metrics && <p>{t('Encara no hi ha cap previsió amb resultat.')}</p>}
    <h3>{t('Patrons personals')}</h3>
    {!patterns.length ? <p>{t('Prova el període de 30 dies. Calen dos grups de cinc dies o més amb resultats diferents.')}</p> : <>
      {patterns.map(({ key, threshold, difference, lower, higher }) => <p key={key}>
        <strong>{t(fields[key][0])} &gt; {number.format(threshold)} {t(fields[key][1])}</strong>
        <br />{t('Fatiga mitjana de l’endemà')} · {number.format(Math.abs(difference))} {t(difference > 0 ? 'punts més' : 'punts menys')}
        {' '}({higher} {t('dies per sobre del llindar i')} {lower} {t('dies a la resta del grup')}).
      </p>)}
      <p>{t('Són associacions del teu diari. No demostren una causa.')}</p>
    </>}
  </section>
}
