import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { isConsentGranted } from '../consent/permissions.js'
import { formatCare } from '../ledger/ledger.js'
import { FinancialTotals } from '../ledger/Reimbursements.jsx'
import { readClinicReport } from './clinicStore.js'
import { predictionDirections } from '../prediction/predictionText.js'
import './clinic.css'

function JournalSummary({ data, length }) {
  const { rows, savedCount, fatigueCount } = data
  const missing = rows.filter(row => row.answers === null)
  const average = fatigueCount ?
    rows.reduce((sum, row) => sum + (row.answers?.fatigue ?? 0), 0) / fatigueCount : null
  const decimal = new Intl.NumberFormat('ca-ES', { maximumFractionDigits: 1 })
  return <section>
    <h3>Registres de salut</h3>
    <p>{savedCount} de {length} dies amb registre · {decimal.format(100 * savedCount / length)} % de cobertura.</p>
    {missing.length > 0 && <p>Dies sense registre · {missing.map(row => row.localDay.slice(5).split('-').reverse().join('/')).join(', ')}</p>}
    <p>{fatigueCount} dies amb puntuació de fatiga (0–4)
      {average !== null && <> · mitjana {decimal.format(average)}/4</>}.</p>
    {fatigueCount > 0 && <ul className="clinic-trend" aria-label="Puntuacions de fatiga per data">
      {rows.filter(row => row.answers?.fatigue != null).map(row => <li key={row.localDay}>
        <time dateTime={row.localDay}>{row.localDay.slice(5).split('-').reverse().join('/')}</time> · {row.answers.fatigue}
      </li>)}
    </ul>}
  </section>
}

export default function Clinic({ profile, today }) {
  const [length, setLength] = useState(7)
  const [fields, setFields] = useState({ diary: true, money: false, care: false, prediction: false })
  const [note, setNote] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState(false)
  const [printing, setPrinting] = useState(false)
  const token = [today, length, fields.diary, fields.money, fields.care, fields.prediction].join('/')
  const current = result?.profile === profile && result?.token === token ? result.data : null
  const change = key => event => setFields(value => ({ ...value, [key]: event.target.checked }))
  const journalAllowed = isConsentGranted(profile, 'diary')
  const ledgerAllowed = isConsentGranted(profile, 'ledger')
  useEffect(() => {
    let active = true
    setError(false)
    readClinicReport(profile.personId, today, length, fields).then(data => {
      if (active) setResult({ profile, token, data })
    }).catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [profile, today, length, fields, token])

  async function print() {
    setPrinting(true)
    try {
      const data = await readClinicReport(profile.personId, today, length, fields)
      flushSync(() => setResult({ profile, token, data }))
      if (document.querySelector('.clinic-report')) window.print()
    } catch { setError(true) }
    finally { setPrinting(false) }
  }

  return <>
    <div className="clinic-controls">
      <a className="consent-back" href="#">Torna al quadern</a>
      <h1 className="route-heading">Resum per a la visita</h1>
      <section className="feature-card">
        <fieldset className="feature-form page-fields" disabled={printing} aria-label="Opcions del resum">
          <label htmlFor="clinic-days">Període del resum</label>
          <select id="clinic-days" value={length} onChange={event => setLength(Number(event.target.value))}>
            <option value="7">7 dies</option><option value="30">30 dies</option>
          </select>
          {journalAllowed && <>
            <label><input type="checkbox" checked={fields.diary} onChange={change('diary')} /> Registres de salut</label>
            <label><input type="checkbox" checked={fields.prediction} onChange={change('prediction')} /> Inclou la previsió</label>
          </>}
          {ledgerAllowed && <>
            <label><input type="checkbox" checked={fields.money} onChange={change('money')} /> Inclou les despeses</label>
            <label><input type="checkbox" checked={fields.care} onChange={change('care')} /> Inclou les cures</label>
          </>}
          <label htmlFor="clinic-note">Observacions per a la visita (opcional)</label>
          <textarea id="clinic-note" value={note} maxLength={240} onChange={event => setNote(event.target.value)} />
          <button type="button" disabled={!current} onClick={print}>Imprimeix o desa en PDF</button>
        </fieldset>
        {error && <p role="alert">No s’ha pogut preparar el resum del perfil.</p>}
      </section>
    </div>
    {current && <article className="feature-card clinic-report" aria-label="Previsualització del resum">
      <h2>Resum per a la visita</h2>
      <p>Demo sintètica · {current.firstDay} – {current.through}</p>
      {current.history && <JournalSummary data={current.history} length={length} />}
      {current.voiceNoteDays?.length > 0 && <section><h3>Notes de veu</h3>
        <p>Dies amb nota de veu · {current.voiceNoteDays.map(day => day.slice(5).split('-').reverse().join('/')).join(', ')}.
          L’àudio es pot escoltar al mòbil durant la visita.</p>
      </section>}
      {current.prediction && <section><h3>Previsió de fatiga</h3>
        <p>{current.prediction.targetDay} · {predictionDirections[current.prediction.direction] ?? 'Dades insuficients'} · {current.prediction.validPairCount} parelles de dies</p>
      </section>}
      {current.finance && fields.money && <section><h3>Despeses i reemborsaments</h3>
        <FinancialTotals summary={current.finance} includeCare={false} /></section>}
      {current.finance && fields.care && <section><h3>Cures no remunerades</h3>
        <p>Temps de cures · {formatCare(current.finance.careMinutes)}</p></section>}
      {note.trim() && <section><h3>Observacions</h3><p className="clinic-note">{note.trim()}</p></section>}
    </article>}
  </>
}
