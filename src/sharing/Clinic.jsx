import Picker from '../Picker.jsx'
import { t, localized, language } from '../language.js'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { isConsentGranted } from '../consent/permissions.js'
import { formatCare } from '../ledger/ledger.js'
import { FinancialTotals } from '../ledger/Reimbursements.jsx'
import ForecastExplanation from '../prediction/ForecastExplanation.jsx'
import { readClinicReport } from './clinicStore.js'
import './clinic.css'

function JournalSummary({ data, length }) {
  const { rows, savedCount, fatigueCount } = data
  const missing = rows.filter(row => row.answers === null)
  const decimal = localized(Intl.NumberFormat, { maximumFractionDigits: 1 })
  const scores = rows.filter(row => row.answers?.fatigue != null).map(({ localDay, answers }) => ({
    localDay, value: answers.six?.fatigue ?? answers.fatigue, max: answers.six ? 10 : 4,
  }))
  return <section>
    <h3>{t("Registres de salut")}</h3>
    <p>{savedCount} {t("de")} {length} {t("dies amb registre ·")} {decimal.format(100 * savedCount / length)} {t("% de cobertura.")}</p>
    {missing.length > 0 && <p>{t("Dies sense registre ·")} {missing.map(row => row.localDay.slice(5).split('-').reverse().join('/')).join(', ')}</p>}
    {[10, 4].map(max => {
      const group = scores.filter(item => item.max === max)
      if (!group.length) return null
      const average = group.reduce((sum, item) => sum + item.value, 0) / group.length
      return <p key={max}>{group.length} {language === "en" && group.length === 1 ? "day with a fatigue score (" : t("dies amb puntuació de fatiga (")}{max === 10 ? '1–10' : '0–4'})
        {t(' · mitjana ')}{decimal.format(average)}/{max}</p>
    })}
    {fatigueCount > 0 && <ul className="clinic-trend" aria-label={t("Puntuacions de fatiga per data")}>
      {scores.map(({ localDay, value, max }) => <li key={localDay}>
        <time dateTime={localDay}>{localDay.slice(5).split('-').reverse().join('/')}</time> · {value}/{max}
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
      <a className="consent-back" href="#">{t("Torna al quadern")}</a>
      <h1 className="route-heading">{t("Resum per a la visita")}</h1>
      <section className="feature-card">
        <fieldset className="feature-form page-fields" disabled={printing} aria-label={t("Opcions del resum")}>
          <label htmlFor="clinic-days">{t("Període del resum")}</label>
          <Picker id="clinic-days" value={length} onChange={event => setLength(Number(event.target.value))}>
            <option value="7">{t("7 dies")}</option><option value="30">{t("30 dies")}</option>
          </Picker>
          {journalAllowed && <>
            <label><input type="checkbox" checked={fields.diary} onChange={change('diary')} /> {t("Registres de salut")}</label>
            <label><input type="checkbox" checked={fields.prediction} onChange={change('prediction')} /> {t("Inclou la previsió")}</label>
          </>}
          {ledgerAllowed && <>
            <label><input type="checkbox" checked={fields.money} onChange={change('money')} /> {t("Inclou les despeses")}</label>
            <label><input type="checkbox" checked={fields.care} onChange={change('care')} /> {t("Inclou les cures")}</label>
          </>}
          <label htmlFor="clinic-note">{t("Observacions per a la visita (opcional)")}</label>
          <textarea id="clinic-note" value={note} maxLength={240} onChange={event => setNote(event.target.value)} />
          <button type="button" disabled={!current} onClick={print}>{t("Imprimeix o desa en PDF")}</button>
        </fieldset>
        {error && <p role="alert">{t("No s’ha pogut preparar el resum del perfil.")}</p>}
      </section>
    </div>
    {current && <article className="feature-card clinic-report" aria-label={t("Previsualització del resum")}>
      <h2>{t("Resum per a la visita")}</h2>
      <p>{t(profile.personal ? 'Diari personal ·' : 'Demo sintètica ·')} {current.firstDay} – {current.through}</p>
      {current.history && <JournalSummary data={current.history} length={length} />}
      {current.voiceNoteDays?.length > 0 && <p>{t('Dies amb notes de veu')} · {current.voiceNoteDays.join(', ')}</p>}
      {current.prediction && <section><h3>{t("Previsió de fatiga")}</h3>
        <p>{current.prediction.targetDay} · {current.prediction.status === 'estimated'
          ? localized(Intl.NumberFormat, { minimumFractionDigits: 1 }).format(current.prediction.tomorrow_fatigue) + t(' / 10 · model sintètic')
            + (current.prediction.weatherFactors ? t(' amb ajust pel temps') : t(' sense ajust pel temps'))
          : t('Dades insuficients')}</p>
        {current.prediction.status === 'estimated' && <ForecastExplanation estimate={current.prediction} />}
      </section>}
      {current.finance && fields.money && <section><h3>{t("Despeses i reemborsaments")}</h3>
        <FinancialTotals summary={current.finance} includeCare={false} /></section>}
      {current.finance && fields.care && <section><h3>{t("Cures no remunerades")}</h3>
        <p>{t("Temps de cures ·")} {formatCare(current.finance.careMinutes)}</p></section>}
      {note.trim() && <section><h3>{t("Observacions")}</h3><p className="clinic-note">{note.trim()}</p></section>}
    </article>}
  </>
}
