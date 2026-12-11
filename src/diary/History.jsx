import { useState } from 'react'
import { SCALES, SYMPTOMS } from './answers.js'
import { summarizeHistory } from './history.js'
import './history.css'

const dateFormat = new Intl.DateTimeFormat('ca-ES', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const dateLabel = day => dateFormat.format(new Date(day + 'T12:00:00Z'))

function DayRow({ localDay, answers }) {
  const date = <time dateTime={localDay}>{dateLabel(localDay)}</time>
  if (!answers) return <li className="history-gap">{date}<span>Sense registre</span></li>
  const symptoms = answers.symptoms === null ? 'Sense resposta' : answers.symptoms.length
    ? SYMPTOMS.filter(item => answers.symptoms.includes(item.value)).map(item => item.label).join(', ')
    : 'Cap símptoma'
  return <li><details>
    <summary>{date}<span>{answers.fatigue === null ? 'Fatiga sense resposta' : `Fatiga · ${answers.fatigue}/4`}</span></summary>
    <dl>
      <div><dt>Símptomes</dt><dd>{symptoms}</dd></div>
      {SCALES.slice(1).map(({ key, title, options }) => <div key={key}>
        <dt>{title}</dt><dd>{options[answers[key]] ?? 'Sense resposta'}</dd>
      </div>)}
    </dl>
  </details></li>
}

export default function History({ profile, authorized, today, history }) {
  const [length, setLength] = useState(7)
  const summary = history.records && summarizeHistory(history.records, today, length)
  return <section className="history">
    <a href="#" className="consent-back"><span aria-hidden="true">←</span> Torna al quadern</a>
    <p className="genre">{profile.name}</p>
    <h1>Historial</h1>
    {!authorized ? <p>Activa el diari de salut per veure els registres. <a href="#permisos">Permisos i dades</a></p>
      : history.error ? <div role="alert">No s’ha pogut llegir l’historial. <button onClick={history.retry}>Torna-ho a provar</button></div>
      : !summary ? <p role="status">Carregant l’historial…</p>
      : <>
        <div className="history-period" role="group" aria-label="Període">
          {[7, 30].map(days => <button key={days} aria-pressed={length === days} onClick={() => setLength(days)}>{days} dies</button>)}
        </div>
        <dl className="history-counts">
          <div><dt>Dies registrats aquesta setmana</dt><dd>{summary.weekCount}</dd></div>
          <div><dt>Registres amb resposta en {length} dies</dt><dd>{summary.answeredCount}</dd></div>
        </dl>
        {summary.savedCount === 0 ? <div className="history-empty">
          <h2>Cap registre en aquest període</h2>
          <p>Pots començar amb el registre d’avui.</p>
          <a className="primary-link" href="#registre">Registre d’avui</a>
        </div> : <>
          <section className="fatigue-chart" aria-labelledby="fatigue-heading">
            <h2 id="fatigue-heading">Fatiga diària</h2>
            <p>{summary.fatigueCount} de {length} dies amb puntuació · escala de 0 a 4</p>
            <div className="fatigue-bars" aria-hidden="true">
              {summary.rows.map(({ localDay, answers }) => <div key={localDay}>
                {answers?.fatigue != null && <i style={{ height: `calc(3px + (100% - 3px) * ${answers.fatigue / 4})` }} />}
              </div>)}
            </div>
            <div className="chart-dates"><span>{dateLabel(summary.rows[0].localDay)}</span><span>{dateLabel(today)}</span></div>
          </section>
          <h2>Registres per dia</h2>
          <ul className="history-days">{[...summary.rows].reverse().map(row => <DayRow key={row.localDay} {...row} />)}</ul>
        </>}
      </>}
  </section>
}
