import { useEffect, useState } from 'react'
import { deleteLedgerEntry, readLedger, saveLedgerEntry } from './ledgerStore.js'
import { eurosToCents, expenseCategories, formatCare, formatMoney, sumLedger } from './ledger.js'
import Applications from './Applications.jsx'
import Reimbursements from './Reimbursements.jsx'

function Entries({ ledger, apply, personId, today, type }) {
  const expense = type === 'expenses'
  const title = expense ? 'Despeses' : 'Cures no remunerades'
  const [editing, setEditing] = useState(null)
  return <section className="feature-card">
    <h2>{title}</h2>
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
      <label htmlFor={type + '-day'}>{expense ? 'Data de la despesa' : 'Data de les cures'}</label>
      <input id={type + '-day'} name="day" type="date" defaultValue={editing?.day ?? today} required />
      {expense && <>
        <label htmlFor="expense-category">Categoria</label>
        <select id="expense-category" name="category" defaultValue={editing?.category}>
          {Object.entries(expenseCategories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </>}
      <label htmlFor={type + '-value'}>{expense ? 'Import en euros' : 'Minuts de cures'}</label>
      <input id={type + '-value'} name={expense ? 'amount' : 'minutes'} inputMode={expense ? 'decimal' : 'numeric'}
        defaultValue={editing && (expense ? editing.amountCents / 100 : editing.careMinutes)} required />
      <div className="form-actions"><button type="submit">
        {editing ? 'Desa els canvis' : expense ? 'Afegeix la despesa' : 'Afegeix les cures'}
      </button>{editing && <button type="button" onClick={() => setEditing(null)}>Cancel·la l’edició</button>}</div>
    </form>
    {ledger[type].length > 0 && <ul className="record-list">{ledger[type].map(row => {
      const name = expense ? expenseCategories[row.category] : 'Cures'
      return <li key={row.id}><div>
        <strong>{name}</strong> · <time dateTime={row.day}>{row.day}</time>
        <p>{expense ? formatMoney(row.amountCents) : formatCare(row.careMinutes)}</p>
      </div><div className="form-actions">
        <button type="button" onClick={() => setEditing(row)}>Edita</button>
        <button type="button" onClick={async () => {
          if (window.confirm('Vols suprimir aquest registre?') && await apply(() => deleteLedgerEntry(personId, type, row.id))) setEditing(null)
        }}>Suprimeix</button>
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
      .catch(() => { if (active) setMessage('No s’ha pogut llegir el llibre de comptes.') })
    return () => { active = false }
  }, [personId, profile, authorized])

  async function apply(operation) {
    setBusy(true)
    setMessage('')
    try {
      setLedger(await operation())
      setMessage('Canvis desats.')
      onChange?.()
      return true
    } catch (error) {
      setMessage(error instanceof RangeError ? error.message : 'No s’han pogut desar els canvis. Comprova el perfil i els permisos.')
      return false
    } finally { setBusy(false) }
  }
  const totals = ledger && sumLedger(ledger)
  return <>
    <a className="consent-back" href="#">Torna al quadern</a>
    <h1 className="route-heading">Llibre de comptes</h1>
    {!authorized ? <p>Activa el llibre de comptes per continuar. <a href="#permisos">Permisos i dades</a></p> : <>
      <p role="status">{message}</p>
      {ledger ? <fieldset className="page-fields" disabled={busy} aria-label="Llibre de comptes">
        <section className="feature-card"><h2>Resum</h2>
          <dl className="result-list"><div><dt>Despeses totals</dt><dd>{formatMoney(totals.amountCents)}</dd></div>
            <div><dt>Cures no remunerades</dt><dd>{formatCare(totals.careMinutes)}</dd></div></dl>
        </section>
        <Entries ledger={ledger} apply={apply} personId={personId} today={today} type="expenses" />
        <Entries ledger={ledger} apply={apply} personId={personId} today={today} type="care" />
        <div className="feature-card feature-form"><label htmlFor="ledger-through">Data de càlcul</label>
          <input id="ledger-through" type="date" value={through} onChange={event => setThrough(event.target.value)} />
          <label htmlFor="ledger-from">Data inicial del resum</label>
          <input id="ledger-from" type="date" value={from} onChange={event => setFrom(event.target.value)} />
        </div>
        <Applications ledger={ledger} personId={personId} today={today} through={through || today} apply={apply} />
        <Reimbursements ledger={ledger} personId={personId} from={from} through={through || today} apply={apply} />
      </fieldset> : !message && <p>Carregant el llibre de comptes…</p>}
    </>}
  </>
}
