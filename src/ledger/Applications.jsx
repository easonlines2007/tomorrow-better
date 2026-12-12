import Picker from '../Picker.jsx'
import { t } from '../language.js'
import { useState } from 'react'
import { eurosToCents, formatMoney } from './ledger.js'
import { deletePayment, saveApplication, savePayment } from './ledgerStore.js'
import { decisionTargetDays, applicationKinds, applicationTimeline, outcomes } from './timeline.js'

function ApplicationForm({ personId, today, editing, done, apply }) {
  const [kind, setKind] = useState(editing?.kind ?? 'cash')
  const [outcome, setOutcome] = useState(editing?.outcome ?? 'pending')
  return <form className="feature-form" onSubmit={async event => {
    event.preventDefault()
    const form = event.currentTarget
    const data = Object.fromEntries(new FormData(form))
    if (await apply(() => saveApplication(personId, { ...data, id: editing?.id }))) {
      form.reset()
      done()
    }
  }}>
    <label htmlFor="application-kind">{t("Tipus de sol·licitud")}</label>
    <Picker id="application-kind" name="kind" value={kind} onChange={event => setKind(event.target.value)}>
      {Object.entries(applicationKinds).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
    </Picker>
    <label htmlFor="application-day">{t("Data de sol·licitud")}</label>
    <input id="application-day" name="day" type="date" defaultValue={editing?.day ?? today} required />
    <label htmlFor="application-outcome">{t("Decisió")}</label>
    <Picker id="application-outcome" name="outcome" value={outcome} onChange={event => setOutcome(event.target.value)}>
      {Object.entries(outcomes).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}
    </Picker>
    {outcome !== 'pending' && <>
      <label htmlFor="decision-day">{t("Data de decisió")}</label>
      <input id="decision-day" name="decisionDay" type="date" defaultValue={editing?.decisionDay ?? today} required />
    </>}
    {outcome === 'approved' && kind === 'service' && <>
      <label htmlFor="service-day">{t("Data d’activació del servei")}</label>
      <input id="service-day" name="serviceDay" type="date" defaultValue={editing?.serviceDay ?? ''} />
    </>}
    <div className="form-actions"><button type="submit">{editing ? t('Desa la decisió') : t('Afegeix la sol·licitud')}</button>
      {editing && <button type="button" onClick={done}>{t("Cancel·la l’edició")}</button>}</div>
  </form>
}

function Payments({ personId, row, payments, today, apply }) {
  const [editing, setEditing] = useState(null)
  return <details>
    <summary>{t("Cobraments de l’ajut")}</summary>
    <form className="feature-form" key={editing?.id ?? 'new'} onSubmit={async event => {
      event.preventDefault()
      const form = event.currentTarget
      const data = new FormData(form)
      if (await apply(() => savePayment(personId, { id: editing?.id, applicationId: row.id,
        day: data.get('day'), amountCents: eurosToCents(data.get('amount')),
      }))) { form.reset(); setEditing(null) }
    }}>
      <label htmlFor={'payment-day-' + row.id}>{t("Data del cobrament")}</label>
      <input id={'payment-day-' + row.id} name="day" type="date" defaultValue={editing?.day ?? today} required />
      <label htmlFor={'payment-amount-' + row.id}>{t("Import rebut en euros")}</label>
      <input id={'payment-amount-' + row.id} name="amount" inputMode="decimal" defaultValue={editing ? editing.amountCents / 100 : ''} required />
      <button type="submit">{editing ? t('Desa el cobrament') : t('Registra el cobrament')}</button>
    </form>
    <ul className="record-list">{payments.map(payment => <li key={payment.id}>
      <span>{payment.day} · {formatMoney(payment.amountCents)}</span>
      <div className="form-actions">
        <button type="button" onClick={() => setEditing(payment)}>{t("Edita el cobrament")}</button>
        <button type="button" onClick={() => {
          if (window.confirm(t('Vols suprimir aquest cobrament?'))) apply(() => deletePayment(personId, payment.id))
        }}>{t("Suprimeix el cobrament")}</button>
      </div>
    </li>)}</ul>
  </details>
}

export default function Applications({ personId, ledger, today, through, apply }) {
  const [editing, setEditing] = useState(null)
  const [formKey, setFormKey] = useState(0)
  const done = () => { setEditing(null); setFormKey(key => key + 1) }
  return <section className="feature-card">
    <h2>{t("Sol·licituds i ajuts")}</h2>
    <ApplicationForm key={editing?.id ?? formKey} editing={editing} apply={apply}
      personId={personId} today={today} done={done} />
    <ul className="record-list applications">{ledger.applications.map(row => {
      const payments = ledger.payments.filter(payment => payment.applicationId === row.id)
      const timeline = applicationTimeline(row, payments, through)
      return <li key={row.id}><article>
        <h3>{t(applicationKinds[row.kind])} · {row.day}</h3>
        <p>{t(timeline?.status) ?? t('Fora del període')}</p>
        {timeline && <dl className="result-list">
          <div><dt>{t("Espera de la decisió")}</dt><dd>{timeline.decisionDays} {t("dies")}</dd></div>
          {timeline.arrivalDays !== null && <div><dt>{row.kind === 'cash' ? t('Espera del cobrament') : t('Espera de l’activació')}</dt>
            <dd>{timeline.arrivalDays} {t("dies")}</dd></div>}
        </dl>}
        {timeline && <p>{t('Objectiu orientatiu de resolució')} · {decisionTargetDays} {t('dies')} · {
          timeline.targetStatus === 'over' ? t('Superat') :
            timeline.targetStatus === 'met' ? t('Assolit') : t('Pendent de decisió')
        }</p>}
        <button type="button" onClick={() => setEditing(row)}>{t("Edita la sol·licitud")}</button>
        {row.kind === 'cash' && row.outcome === 'approved' &&
          <Payments personId={personId} row={row} payments={payments} today={today} apply={apply} />}
      </article></li>
    })}</ul>
  </section>
}
