import Picker from '../Picker.jsx'
import { t } from '../language.js'
import { useState } from 'react'
import { expenseCategories, eurosToCents, formatCare, formatMoney } from './ledger.js'
import { applicationKinds } from './timeline.js'
import { deleteMatch, linkExpense, saveMatch } from './ledgerStore.js'
import { suggestedLinks } from './reimbursements.js'
import CostTrend from './CostTrend.jsx'
import { costTrend } from './costTrend.js'

const expenseLabel = row => t(expenseCategories[row.category]) + ' · ' + row.day + ' · ' + formatMoney(row.amountCents)
const applicationLabel = row => t(applicationKinds[row.kind]) + ' · ' + row.day
const paymentLabel = row => row.day + ' · ' + formatMoney(row.amountCents)

export function FinancialTotals({ summary, includeCare = true }) {
  return <dl className="result-list">
    <div><dt>{t("Avançat per la família")}</dt><dd>{formatMoney(summary.frontedCents)}</dd></div>
    <div><dt>{t("Reemborsat")}</dt><dd>{formatMoney(summary.matchedCents)}</dd></div>
    <div><dt>{t("Cost net de la família")}</dt><dd>{formatMoney(summary.netCents)}</dd></div>
    <div><dt>{t("Ajuts sense assignar")}</dt><dd>{formatMoney(summary.unmatchedCents)}</dd></div>
    {includeCare && <div><dt>{t("Temps de cures")}</dt><dd>{formatCare(summary.careMinutes)}</dd></div>}
  </dl>
}

export default function Reimbursements({ personId, ledger, period, breakdown, apply }) {
  const { expenses, applications, payments, links, matches } = ledger
  const [editing, setEditing] = useState(null)
  const { from, through } = period
  const { summary } = breakdown
  const suggestions = suggestedLinks(ledger, period)

  if (!expenses.length && !ledger.care.length && !payments.length) return null
  return <section className="feature-card ledger-repayments">
    {expenses.length > 0 && applications.length > 0 && <h2>{t('Avançaments i reemborsaments')}</h2>}
    {suggestions.length > 0 && <details className="link-suggestions">
      <summary>{t('Despeses durant l’espera per revisar')} ({suggestions.length})</summary>
      <p>{t('La data coincideix. Confirma la relació abans de comptar la despesa com a avançament.')}</p>
      <ul className="record-list">{suggestions.map(({ expense, application }) =>
        <li key={expense.id + application.id}>
          <span>{expenseLabel(expense)} · {applicationLabel(application)}</span>
          <button type="button" onClick={() => apply(() => linkExpense(personId, expense.id, application.id))}>
            {t('Confirma el vincle')}
          </button>
        </li>)}</ul>
    </details>}
    {expenses.length > 0 && applications.length > 0 && <details className="ledger-manage">
      <summary>{t('Gestiona els vincles i reemborsaments')}</summary>
      <form className="feature-form" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      apply(() => linkExpense(personId, data.get('expenseId'), data.get('applicationId')))
    }}>
      <label htmlFor="link-expense">{t("Despesa per vincular")}</label>
      <Picker id="link-expense" name="expenseId">{expenses.map(row => <option key={row.id} value={row.id}>{expenseLabel(row)}</option>)}</Picker>
      <label htmlFor="link-application">{t("Sol·licitud vinculada")}</label>
      <Picker id="link-application" name="applicationId">{applications.map(row => <option key={row.id} value={row.id}>{applicationLabel(row)}</option>)}</Picker>
      <button type="submit">{t("Vincula la despesa")}</button>
    </form>
    {links.length > 0 && <ul className="record-list">{links.map(row =>
      <li key={row.expenseId + row.applicationId}>
        <span>{expenseLabel(expenses.find(item => item.id === row.expenseId))} · {applicationLabel(applications.find(item => item.id === row.applicationId))}</span>
        <button type="button" onClick={() => apply(() => linkExpense(personId, row.expenseId, row.applicationId, false))}>{t("Desvincula")}</button>
      </li>)}</ul>}
    {links.length > 0 && payments.length > 0 && <form className="feature-form" key={editing?.id ?? 'new'}
      onSubmit={async event => {
        event.preventDefault()
        const form = event.currentTarget
        const data = Object.fromEntries(new FormData(form))
        if (await apply(() => saveMatch(personId, { ...data, id: editing?.id, amountCents: eurosToCents(data.amount) }))) {
          form.reset()
          setEditing(null)
        }
      }}>
      <label htmlFor="match-payment">{t("Cobrament per assignar")}</label>
      <Picker id="match-payment" name="paymentId" defaultValue={editing?.paymentId}>
        {payments.map(row => <option key={row.id} value={row.id}>{paymentLabel(row)}</option>)}
      </Picker>
      <label htmlFor="match-expense">{t("Despesa reemborsada")}</label>
      <Picker id="match-expense" name="expenseId" defaultValue={editing?.expenseId}>
        {expenses.filter(row => links.some(link => link.expenseId === row.id))
          .map(row => <option key={row.id} value={row.id}>{expenseLabel(row)}</option>)}
      </Picker>
      <label htmlFor="match-amount">{t("Reemborsament en euros")}</label>
      <input id="match-amount" name="amount" inputMode="decimal" defaultValue={editing ? editing.amountCents / 100 : ''} required />
      <button type="submit">{editing ? t('Desa l’assignació') : t('Assigna el cobrament')}</button>
    </form>}
    {matches.length > 0 && <ul className="record-list">{matches.map(row =>
      <li key={row.id}><span>{expenseLabel(expenses.find(item => item.id === row.expenseId))} · {formatMoney(summary.matched.get(row.id))}</span>
        <div className="form-actions"><button type="button" onClick={() => setEditing(row)}>{t("Edita l’assignació")}</button>
          <button type="button" onClick={async () => {
            if (await apply(() => deleteMatch(personId, row.id))) setEditing(null)
          }}>{t("Retira l’assignació")}</button></div>
      </li>)}</ul>}
    </details>}
    <CostTrend points={costTrend(ledger, period, breakdown)} from={from} through={through} />
  </section>
}
