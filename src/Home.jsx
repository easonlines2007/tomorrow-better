import { t, localized } from './language.js'
import { trialMode } from './database.js'
import { Icon } from './Navigation.jsx'
import { summarizeHistory } from './diary/history.js'
import { useForecast } from './prediction/useForecast.js'
import ForecastExplanation from './prediction/ForecastExplanation.jsx'

const date = localized(Intl.DateTimeFormat, { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
const weekday = localized(Intl.DateTimeFormat, { weekday: 'short', timeZone: 'UTC' })
const number = localized(Intl.NumberFormat, { minimumFractionDigits: 1, maximumFractionDigits: 1 })

function Week({ rows, savedCount }) {
  return <a className="daily-card week" href="#historial">
    <h2>{t('Últims 7 dies')}<Icon name="arrow" /></h2>
    <div className="week-strip">{rows.map(({ localDay, answers }) =>
      <div key={localDay}>
        <time dateTime={localDay}>{weekday.format(new Date(localDay)).replace('.', '')}</time>
        <span className={answers ? 'recorded' : ''} aria-label={answers ? t('Desat') : t('Sense registre')}>
          {answers ? <Icon name="check" size={18} /> : Number(localDay.slice(-2))}
        </span>
      </div>)}</div>
    <p>{savedCount} / 7 {t('dies registrats')}</p>
  </a>
}

export default function Home({ profile, today, history, authorized, notice, weatherUpdate }) {
  const summary = history.records && summarizeHistory(history.records, today, 7)
  const answers = summary?.rows.at(-1).answers
  const result = useForecast(profile, today, authorized && !!answers?.six, weatherUpdate)
  const estimate = result?.estimate
  const demo = profile.demo
  const loadingDay = authorized && !trialMode && !summary && !history.error
  const loadingCards = answers?.six && !result
  return <section className="daily">
    {notice && <p className="home-notice" role="status">{t(notice)}</p>}
    <div className="today-panel" aria-busy={loadingDay}>
      <time dateTime={today}>{date.format(new Date(today))}</time>
      <h1>{trialMode ? profile.name : demo ? t('Hola,') + ' ' + profile.name + '!' : t('Com et trobes avui?')}</h1>
      {answers && !trialMode && <div className="day-values">
        {answers.six?.fatigue != null && <span>{t('Fatiga')} <b>{answers.six.fatigue}/10</b></span>}
        {answers.six?.stress != null && <span>{t('Estrès')} <b>{answers.six.stress}/5</b></span>}
        {answers.six?.fatigue == null && answers.six?.stress == null && <span>{t('Registre d’avui desat.')}</span>}
      </div>}
      <a className="primary-link" href={authorized ? '#registre' : '#permisos'}>
        <Icon name="pen" size={20} />{!authorized ? t('Activa el diari') : answers && !trialMode ? t('Edita el registre') : t('Registre d’avui')}
      </a>
    </div>
    {trialMode ? <a href="#permisos" className="consent-back">{t('Permisos i dades')}</a> :
      loadingDay || loadingCards ? <p className="reading-status" role="status">{t('Carregant registres…')}</p> :
      authorized && summary && <div className="daily-grid">
        {answers && <a className="daily-card outlook" href="#previsio">
          <h2>{t('Fatiga de demà')}<Icon name="arrow" /></h2>
          {estimate?.status === 'estimated' ? <>
            <div className="daily-score"><strong>{number.format(estimate.tomorrow_fatigue)}</strong> / 10</div>
            <ForecastExplanation compact estimate={estimate} />
          </> : <p>{result?.error ? t('No s’ha pogut llegir el registre d’avui.') :
            estimate ? t('Completa les sis dades per veure la previsió.') : t('Carregant registres…')}</p>}
        </a>}
        <Week {...summary} />
      </div>}
    {history.error && <p role="alert">{t('No s’ha pogut llegir l’historial.')} <button onClick={history.retry}>{t('Torna-ho a provar')}</button></p>}
  </section>
}
