import { useEffect, useRef, useState } from 'react'
import { Icon } from '../Navigation.jsx'
import Picker from '../Picker.jsx'
import { t, localized } from '../language.js'
import { deleteLedgerEntry, readLedger, saveLedgerEntry } from './ledgerStore.js'
import { eurosToCents, expenseCategories, formatCare, formatMoney, sumLedger } from './ledger.js'
import { financialBreakdown } from './reimbursements.js'
import { applicationTimeline } from './timeline.js'
import Applications from './Applications.jsx'
import LedgerOverview from './LedgerOverview.jsx'
import Reimbursements from './Reimbursements.jsx'
import './ledger.css'

const date = localized(Intl.DateTimeFormat, { dateStyle: 'medium', timeZone: 'UTC' })
const entryTypes = ['expenses', 'care']

function EntryForm({ apply, personId, today, type, editing, done }) {
  const expense = type === 'expenses'
  const value = useRef(null)
  useEffect(() => {
    if (!editing) return
    value.current.focus({ preventScroll: true })
    value.current.select()
    value.current.closest('details').scrollIntoView({ block: 'start' })
  }, [editing])

  async function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const success = await apply(() => saveLedgerEntry(personId, type, {
      id: editing?.id, day: fields.get('day'), category: fields.get('category'),
      amountCents: expense ? eurosToCents(fields.get('amount')) : undefined,
      careMinutes: expense ? undefined : Number(fields.get('minutes')),
    }))
    if (success) {
      form.reset()
      done()
    }
  }

  async function remove() {
    if (!window.confirm(t('Vols suprimir aquest registre?'))) return
    if (await apply(() => deleteLedgerEntry(personId, type, editing.id))) done()
  }

  return <section className="feature-card">
    <form className="feature-form" onSubmit={submit}>
      <label htmlFor={type + '-value'}>{expense ? t('Import en euros') : t('Minuts de cures')}</label>
      <input ref={value} id={type + '-value'} name={expense ? 'amount' : 'minutes'} inputMode={expense ? 'decimal' : 'numeric'}
        placeholder={expense ? formatMoney(0).replace(/[^0.,]/g, '') : '0'} defaultValue={editing ? (expense ? editing.amountCents / 100 : editing.careMinutes) : ''} required />
      {!expense && <div className="care-presets">
        {[15, 30, 60, 120].map(minutes =>
          <button type="button" key={minutes} onClick={() => { value.current.value = minutes }}>
            {minutes < 60 ? minutes + ' ' + t('min') : minutes / 60 + ' ' + t('h')}
          </button>)}
      </div>}
      {expense && <>
        <label htmlFor="expense-category">{t('Categoria')}</label>
        <Picker id="expense-category" name="category" defaultValue={editing?.category}>
          {Object.entries(expenseCategories).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
        </Picker>
      </>}
      <label htmlFor={type + '-day'}>{expense ? t('Data de la despesa') : t('Data de les cures')}</label>
      <input id={type + '-day'} name="day" type="date" defaultValue={editing?.day ?? today} required />
      <div className="form-actions"><button type="submit">
        {editing ? t('Desa els canvis') : expense ? t('Afegeix la despesa') : t('Afegeix les cures')}
      </button>{editing && <>
        <button type="button" onClick={done}>{t('Cancel·la l’edició')}</button>
        <button type="button" className="remove-entry" onClick={remove}>{t('Suprimeix')}</button>
      </>}</div>
    </form>
  </section>
}

function RecentEntries({ ledger, period, edit }) {
  const [all, setAll] = useState(false)
  const rows = entryTypes.flatMap(type => ledger[type].map(row => ({ ...row, type })))
    .sort((a, b) => b.day.localeCompare(a.day))
  const recent = rows.filter(row => row.day >= period.from && row.day <= period.through).slice(0, 4)
  if (!rows.length) return null
  return <section className="feature-card ledger-entries">
    <h2>{all ? t('Totes les despeses i cures') : t('Moviments recents')}</h2>
    {!all && !recent.length && <p>{t('Encara no hi ha despeses ni cures en aquest període.')}</p>}
    <ul className="record-list">{(all ? rows : recent).map(row => {
      const expense = row.type === 'expenses'
      return <li key={row.id}><button type="button" onClick={() => edit(row)}>
        <span><strong>{expense ? t(expenseCategories[row.category]) : t('Cures no remunerades')}</strong>
          <time dateTime={row.day}>{date.format(new Date(row.day))}</time></span>
        <b>{expense ? formatMoney(row.amountCents) : formatCare(row.careMinutes)}</b>
        <span className="visually-hidden">{t('Edita')}</span><Icon name="pen" size={18} />
      </button></li>
    })}</ul>
    {recent.length < rows.length && <button className="show-entries" type="button" aria-expanded={all}
      onClick={() => setAll(!all)}>{all ? t('Mostra’n menys') : t('Mostra tots els moviments') + ' · ' + rows.length}</button>}
  </section>
}

export default function Ledger({ profile, authorized, today, onChange }) {
  const { personId } = profile
  const [ledger, setLedger] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [through, setThrough] = useState(today)
  const [from, setFrom] = useState('')
  const [editing, setEditing] = useState(null)
  const drawers = useRef({})
  useEffect(() => {
    if (!authorized) return
    let active = true
    readLedger(personId).then(data => { if (active) setLedger(data) })
      .catch(() => { if (active) setMessage('No s’ha pogut llegir el llibre de comptes.') })
    return () => { active = false }
  }, [personId, profile, authorized])

  useEffect(() => {
    if (!ledger || !message) return
    const clear = setTimeout(() => setMessage(''), message === 'Canvis desats.' ? 2600 : 6500)
    return () => clearTimeout(clear)
  }, [message, ledger])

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
  function edit(row) {
    drawers.current[row.type].open = true
    setEditing(row)
  }
  function finishEditing(type) {
    if (editing?.type !== type) return
    setEditing(null)
    const drawer = drawers.current[type]
    drawer.open = false
    drawer.querySelector('summary').focus()
  }

  const end = through || today
  const period = { from, through: end }
  const breakdown = ledger && from <= end && financialBreakdown(ledger, period)
  const latest = ledger?.applications.filter(row => row.day <= end).sort((a, b) => b.day.localeCompare(a.day))[0]
  const wait = latest && applicationTimeline(latest, ledger.payments, end)
  return <section className="ledger">
    <h1 className="route-heading">{t('Llibre de comptes')}</h1>
    {!authorized ? <div className="feature-card ledger-locked">
      <Icon name="wallet" size={32} />
      <p>{t('Activa el llibre de comptes per continuar.')}</p>
      <a className="primary-link" href="#permisos">{t('Permisos i dades')}<Icon name="arrow" size={19} /></a>
    </div> : <>
      <p className="ledger-note" role="status">{t(message)}</p>
      {ledger ? <fieldset className="page-fields" disabled={busy} onInput={() => setMessage('')} aria-label={t('Llibre de comptes')}>
        {breakdown && <LedgerOverview summary={breakdown.summary} amountCents={sumLedger(ledger, from, end).amountCents} />}
        <div className="ledger-actions">
          {entryTypes.map(type => {
            const row = editing?.type === type ? editing : null
            return <details key={type} ref={element => { drawers.current[type] = element }}>
              <summary>
                <span className="action-symbol"><Icon name={type === 'expenses' ? 'wallet' : 'clock'} size={20} /></span>
                {row ? t('Edita') + ' · ' + t(type === 'expenses' ? 'Despeses' : 'Cures')
                  : t(type === 'expenses' ? 'Anota una despesa' : 'Anota temps de cures')}
              </summary>
              <EntryForm key={row?.id ?? 'new'} apply={apply} personId={personId} today={today} type={type}
                editing={row} done={() => finishEditing(type)} />
            </details>
          })}
          <details>
            <summary>
              <span className="action-symbol"><Icon name="report" size={20} /></span>
              <span>{t('Sol·licituds i ajuts')}
                {wait && <small>{t('Última sol·licitud')} · {t(wait.status)}
                  {wait.arrivalDays !== null && <> · {wait.arrivalDays} {t('dies')}</>}</small>}
              </span>
            </summary>
            <Applications ledger={ledger} personId={personId} today={today} through={end} apply={apply} />
          </details>
          <details>
            <summary>
              <span className="action-symbol"><Icon name="calendar" size={20} /></span>
              <span>{t('Període')}<small>{from ? date.format(new Date(from)) + ' – ' : t('Fins al') + ' '}{date.format(new Date(end))}</small></span>
            </summary>
            <div className="feature-form">
              <label htmlFor="ledger-through">{t('Data de càlcul')}</label>
              <input id="ledger-through" type="date" value={through} onChange={event => setThrough(event.target.value)} />
              <label htmlFor="ledger-from">{t('Data inicial del resum')}</label>
              <input id="ledger-from" type="date" value={from} onChange={event => setFrom(event.target.value)} />
              {(from || through !== today) && <button type="button" onClick={() => { setFrom(''); setThrough(today) }}>{t('Restableix el període')}</button>}
            </div>
          </details>
        </div>
        {from > end ? <p role="alert">{t('Comprova l’ordre de les dates.')}</p> : <>
          <RecentEntries ledger={ledger} period={period} edit={edit} />
          <Reimbursements ledger={ledger} personId={personId} period={period} breakdown={breakdown} apply={apply} />
        </>}
      </fieldset> : !message && <p className="reading-status" role="status">{t('Carregant el llibre de comptes…')}</p>}
    </>}
  </section>
}
