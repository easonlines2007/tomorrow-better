import { t, localized } from '../language.js'
import { useEffect, useState } from 'react'
import { listVoiceNoteDays } from './voiceNotes.js'
import VoiceNotes from './VoiceNotes.jsx'
import { SCALES, SYMPTOMS } from './answers.js'
import { summarizeHistory } from './history.js'
import { changes } from './symptomChanges.js'
import { watchFields } from '../wearable/wearableData.js'
import ForecastReview from './ForecastReview.jsx'
import './history.css'

const dateFormat = localized(Intl.DateTimeFormat, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const dateLabel = day => dateFormat.format(new Date(day + 'T12:00:00Z'))

function RecordedDays({ profile, firstDay, today }) {
  const [days, setDays] = useState([])
  const [selected, setSelected] = useState(null)
  useEffect(() => {
    let active = true
    listVoiceNoteDays(profile.personId, firstDay, today).then(list => {
      if (active) setDays(list.reverse())
    }).catch(() => { if (active) setDays([]) })
    return () => { active = false }
  }, [profile.personId, firstDay, today])
  if (!days.length) return null
  return <section>
    <h2>{t('Notes de veu')}</h2>
    <div className="recorded-days">{days.map(day =>
      <button key={day} type="button" aria-expanded={selected === day}
        onClick={() => setSelected(selected === day ? null : day)}>{dateLabel(day)}</button>)}</div>
    {selected && <VoiceNotes playback key={selected} profile={profile} day={selected}
      onEmpty={() => {
        setDays(current => current.filter(day => day !== selected))
        setSelected(null)
      }} />}
  </section>
}

function DayRow({ localDay, answers, personal }) {
  const date = <time dateTime={localDay}>{dateLabel(localDay)}</time>
  if (!answers) return <li className="history-gap">{date}<span>{t("Sense registre")}</span></li>
  const symptoms = answers.symptoms === null ? t('Sense resposta') : answers.symptoms.length
    ? SYMPTOMS.filter(item => answers.symptoms.includes(item.value)).map(item => t(item.label)).join(', ')
    : t('Cap símptoma')
  return <li><details>
    <summary>{date}<span>{answers.fatigue === null ? t('Fatiga sense resposta') : `${t('Fatiga')} · ${answers.six?.fatigue ?? answers.fatigue}/${answers.six ? 10 : 4}`}</span></summary>
    <dl>
      <div><dt>{t("Símptomes")}</dt><dd>{symptoms}</dd></div>
      {answers.changes?.length > 0 && <div><dt>{t('Canvis dels símptomes')}</dt>
        <dd>{answers.changes.map(key => t(changes[key])).join(' · ')}</dd></div>}
      {answers.six ? <>
        <div><dt>{t("Estrès d’avui")}</dt><dd>{answers.six.stress == null ? t('Sense resposta') : answers.six.stress + '/5'}</dd></div>
        {SCALES.filter(({ key }) => ['sleep', 'activity'].includes(key) && answers[key] != null).map(({ key, title, options }) =>
          <div key={key}><dt>{t(title)}</dt><dd>{t(options[answers[key]])}</dd></div>)}
        {watchFields.map(({ key, label, unit }) => <div key={key}>
          <dt>{t(label)} {!personal && t("· simulació")}</dt><dd>{answers.six[key] == null ? t('Sense dades') : answers.six[key] + ' ' + t(unit)}</dd>
        </div>)}
      </> : SCALES.slice(1).map(({ key, title, options }) => <div key={key}>
        <dt>{t(title)}</dt><dd>{t(options[answers[key]]) ?? t('Sense resposta')}</dd>
      </div>)}
    </dl>
  </details></li>
}

export default function History({ profile, authorized, today, history, advance, busy }) {
  const [length, setLength] = useState(7)
  const summary = history.records && summarizeHistory(history.records, today, length)
  return <section className="history">
    <h1>{t("Historial")}</h1>
    {!authorized ? <p>{t("Activa el diari de salut per veure els registres.")} <a href="#permisos">{t("Permisos i dades")}</a></p>
      : history.error ? <div role="alert">{t("No s’ha pogut llegir l’historial.")} <button onClick={history.retry}>{t("Torna-ho a provar")}</button></div>
      : !summary ? <p className="reading-status" role="status">{t("Carregant l’historial…")}</p>
      : <>
        <div className="history-period" role="group" aria-label={t("Període")}>
          {[7, 30].map(days => <button key={days} aria-pressed={length === days} onClick={() => setLength(days)}>{days} {t("dies")}</button>)}
        </div>
        <dl className="history-counts">
          <div><dt>{t("Dies registrats aquesta setmana")}</dt><dd>{summary.weekCount}</dd></div>
          <div><dt>{t("Registres amb resposta en")} {length} {t("dies")}</dt><dd>{summary.answeredCount}</dd></div>
        </dl>
        <RecordedDays key={length} profile={profile} firstDay={summary.rows[0].localDay} today={today} />
        {summary.savedCount === 0 ? <div className="history-empty">
          <h2>{t("Cap registre en aquest període")}</h2>
          <p>{t("Pots començar amb el registre d’avui.")}</p>
          <a className="primary-link" href="#registre">{t("Registre d’avui")}</a>
        </div> : <>
          <section className="fatigue-chart" aria-labelledby="fatigue-heading">
            <h2 id="fatigue-heading">{t("Fatiga diària")}</h2>
            <p>{summary.fatigueCount} {t("de")} {length} {t(summary.rows.some(row => row.answers && !row.answers.six)
              ? 'dies amb puntuació · alçada relativa a cada escala (1–10 o 0–4)' : 'dies amb puntuació')}</p>
            <div className="fatigue-bars" key={length} aria-hidden="true">
              {summary.rows.map(({ localDay, answers }) => <div key={localDay}>
                {answers?.fatigue != null && <i style={{ height: `calc(3px + (100% - 3px) * ${answers.six ? (answers.six.fatigue - 1) / 9 : answers.fatigue / 4})` }} />}
              </div>)}
            </div>
            <div className="chart-dates"><span>{dateLabel(summary.rows[0].localDay)}</span><span>{dateLabel(today)}</span></div>
          </section>
          <ForecastReview records={history.records} profile={profile} first={summary.rows[0].localDay}
            today={today} advance={advance} busy={busy} />
          <h2>{t("Registres per dia")}</h2>
          <ul className="history-days">{[...summary.rows].reverse().map(row => <DayRow personal={profile.personal} key={row.localDay} {...row} />)}</ul>
        </>}
      </>}
  </section>
}
