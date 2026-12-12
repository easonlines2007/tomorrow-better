import Picker from '../Picker.jsx'
import { t } from '../language.js'
import { useEffect, useState } from 'react'
import { deleteLedgerEntry, readLedger, saveLedgerEntry } from './ledgerStore.js'
import { eurosToCents, expenseCategories, formatCare, formatMoney, sumLedger } from './ledger.js'
import { applicationTimeline } from './timeline.js'
import Applications from './Applications.jsx'
import Reimbursements from './Reimbursements.jsx'

function Entries({ ledger, apply, personId, today, type }) {
  const expense = type === 'expenses'
  const title = expense ? t('Despeses') : t('Cures no remunerades')
  const [editing, setEditing] = useState(null)
  return <section className="feature-card">
    <h2>{t(title)}</h2>
    <form className="feature-form" key={editing?.id ?? 'new'} onSubmit={async event => {
      event.preventDefault()
      const form = event.currentTarget
      const fields = new FormData(form)
      const success = await apply(() => saveLedgerEntry(personId, type, {
        id: editing?.id, day: fields.get('day'), category: fields.get('category'),
        amountCents: expense ? eurosToCents(fields.get('amount')) : undefined,
        careMinutes: expense ? undefined : Number(fields.get('minutes')),
      }))
      if (success) { form.reset(); setEditing(null) }
    }}>
      <label htmlFor={type + '-day'}>{expense ? t('Data de la despesa') : t('Data de les cures')}</label>
      <input id={type + '-day'} name="day" type="date" defaultValue={editing?.day ?? today} required />
      {expense && <>
        <label htmlFor="expense-category">{t("Categoria")}</label>
        <Picker id="expense-category" name="category" defaultValue={editing?.category}>
          {Object.entries(expenseCategories).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </Picker>
      </>}
      <label htmlFor={type + '-value'}>{expense ? t('Import en euros') : t('Minuts de cures')}</label>
      <input id={type + '-value'} name={expense ? 'amount' : 'minutes'} inputMode={expense ? 'decimal' : 'numeric'}
        defaultValue={editing && (expense ? editing.amountCents / 100 : editing.careMinutes)} required />
      <div className="form-actions"><button type="submit">
        {editing ? t('Desa els canvis') : expense ? t('Afegeix la despesa') : t('Afegeix les cures')}
      </button>{editing && <button type="button" onClick={() => setEditing(null)}>{t("Cancel·la l’edició")}</button>}</div>
    </form>
    {ledger[type].length > 0 && <ul className="record-list">{ledger[type].map(row => {
      const name = expense ? expenseCategories[row.category] : t('Cures')
      return <li key={row.id}><div>
        <strong>{t(name)}</strong> · <time dateTime={row.day}>{row.day}</time>
        <p>{expense ? formatMoney(row.amountCents) : formatCare(row.careMinutes)}</p>
      </div><div className="form-actions">
        <button type="button" onClick={() => setEditing(row)}>{t("Edita")}</button>
        <button type="button" onClick={async () => {
          if (window.confirm(t('Vols suprimir aquest registre?')) && await apply(() => deleteLedgerEntry(personId, type, row.id))) setEditing(null)
        }}>{t("Suprimeix")}</button>
      </div></li>
    })}</ul>}
  </section>
}

export default function Ledger({ profile, authorized, today, onChange }) {
  const { personId } = profile
  const [ledger, setLedger] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [through, setThrough] = useState(today)
  const [from, setFrom] = useState('')
  useEffect(() => {
    if (!authorized) return
    let active = true
    readLedger(personId).then(data => { if (active) setLedger(data) })
      .catch(() => { if (active) setMessage(t('No s’ha pogut llegir el llibre de comptes.')) })
    return () => { active = false }
  }, [personId, profile, authorized])

  async function apply(operation) {
    setBusy(true)
    setMessage('')
    try {
      setLedger(await operation())
      setMessage(t('Canvis desats.'))
      onChange?.()
      return true
    } catch (error) {
      setMessage(error instanceof RangeError ? error.message : t('No s’han pogut desar els canvis. Comprova el perfil i els permisos.'))
      return false
    } finally { setBusy(false) }
  }
  const end = through || today
  const totals = ledger && sumLedger(ledger, from, end)
  const latest = ledger?.applications.filter(row => row.day <= end).sort((a, b) => b.day.localeCompare(a.day))[0]
  const wait = latest && applicationTimeline(latest, ledger.payments, end)
  return <>
    <h1 className="route-heading">{t("Llibre de comptes")}</h1>
    {!authorized ? <p>{t("Activa el llibre de comptes per continuar.")} <a href="#permisos">{t("Permisos i dades")}</a></p> : <>
      <p role="status">{t(message)}</p>
      {ledger ? <fieldset className="page-fields" disabled={busy} aria-label={t("Llibre de comptes")}>
        {from <= end && <section className="feature-card cost-overview"><h2>{t("Resum")}</h2>
          <dl className="result-list"><div><dt>{t("Despeses totals")}</dt><dd>{formatMoney(totals.amountCents)}</dd></div>
            <div><dt>{t("Temps de cures")}</dt><dd>{formatCare(totals.careMinutes)}</dd></div></dl>
          {wait && <p>{t('Última sol·licitud')} · {latest.day}<br />
            {t('Decisió')} · {wait.decisionDays} {t('dies')} · {t(wait.status)}
            {wait.arrivalDays !== null && <> · {latest.kind === 'cash' ? t('Espera del cobrament') : t('Espera de l’activació')} · {wait.arrivalDays} {t('dies')}</>}
          </p>}
        </section>}
        <div className="ledger-actions">
          {['expenses', 'care'].map(type => <details key={type}>
            <summary>{t(type === 'expenses' ? 'Despeses' : 'Cures')}</summary>
            <Entries ledger={ledger} apply={apply} personId={personId} today={today} type={type} />
          </details>)}
          <details><summary>{t('Sol·licituds i ajuts')}</summary>
            <Applications ledger={ledger} personId={personId} today={today} through={end} apply={apply} />
          </details>
          <details><summary>{t('Període')}</summary>
          <div className="feature-form"><label htmlFor="ledger-through">{t("Data de càlcul")}</label>
          <input id="ledger-through" type="date" value={through} onChange={event => setThrough(event.target.value)} />
          <label htmlFor="ledger-from">{t("Data inicial del resum")}</label>
          <input id="ledger-from" type="date" value={from} onChange={event => setFrom(event.target.value)} />
          </div></details>
        </div>
        {from > end ? <p role="alert">{t('Comprova l’ordre de les dates.')}</p> :
          <Reimbursements ledger={ledger} personId={personId} from={from} through={end} apply={apply} />}
      </fieldset> : !message && <p className="reading-status" role="status">{t("Carregant el llibre de comptes…")}</p>}
    </>}
  </>
}
