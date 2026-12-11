import { useState } from 'react'
import { expenseCategories, eurosToCents, formatCare, formatMoney } from './ledger.js'
import { applicationKinds } from './timeline.js'
import { deleteMatch, linkExpense, saveMatch } from './ledgerStore.js'
import { financialSummary } from './reimbursements.js'

const expenseLabel = row => expenseCategories[row.category] + ' · ' + row.day + ' · ' + formatMoney(row.amountCents)
const applicationLabel = row => applicationKinds[row.kind] + ' · ' + row.day
const paymentLabel = row => row.day + ' · ' + formatMoney(row.amountCents)

export function FinancialTotals({ summary, includeCare = true }) {
  return <dl className="result-list">
    <div><dt>Avançat per la família</dt><dd>{formatMoney(summary.frontedCents)}</dd></div>
    <div><dt>Reemborsat</dt><dd>{formatMoney(summary.matchedCents)}</dd></div>
    <div><dt>Cost net de la família</dt><dd>{formatMoney(summary.netCents)}</dd></div>
    <div><dt>Ajuts sense assignar</dt><dd>{formatMoney(summary.unmatchedCents)}</dd></div>
    {includeCare && <div><dt>Temps de cures</dt><dd>{formatCare(summary.careMinutes)}</dd></div>}
  </dl>
}

export default function Reimbursements({ personId, ledger, from, through, apply }) {
  const { expenses, applications, payments, links, matches } = ledger
  const [editing, setEditing] = useState(null)
  const summary = financialSummary(ledger, { from, through })

  return <section className="feature-card">
    <h2>Avançaments i reemborsaments</h2>
    <FinancialTotals summary={summary} />
    {expenses.length > 0 && applications.length > 0 && <form className="feature-form" onSubmit={event => {
      event.preventDefault()
      const data = new FormData(event.currentTarget)
      apply(() => linkExpense(personId, data.get('expenseId'), data.get('applicationId')))
    }}>
      <label htmlFor="link-expense">Despesa per vincular</label>
      <select id="link-expense" name="expenseId">{expenses.map(row => <option key={row.id} value={row.id}>{expenseLabel(row)}</option>)}</select>
      <label htmlFor="link-application">Sol·licitud vinculada</label>
      <select id="link-application" name="applicationId">{applications.map(row => <option key={row.id} value={row.id}>{applicationLabel(row)}</option>)}</select>
      <button type="submit">Vincula la despesa</button>
    </form>}
    {links.length > 0 && <ul className="record-list">{links.map(row =>
      <li key={row.expenseId + row.applicationId}>
        <span>{expenseLabel(expenses.find(item => item.id === row.expenseId))} · {applicationLabel(applications.find(item => item.id === row.applicationId))}</span>
        <button type="button" onClick={() => apply(() => linkExpense(personId, row.expenseId, row.applicationId, false))}>Desvincula</button>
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
      <label htmlFor="match-payment">Cobrament per assignar</label>
      <select id="match-payment" name="paymentId" defaultValue={editing?.paymentId}>
        {payments.map(row => <option key={row.id} value={row.id}>{paymentLabel(row)}</option>)}
      </select>
      <label htmlFor="match-expense">Despesa reemborsada</label>
      <select id="match-expense" name="expenseId" defaultValue={editing?.expenseId}>
        {expenses.filter(row => links.some(link => link.expenseId === row.id))
          .map(row => <option key={row.id} value={row.id}>{expenseLabel(row)}</option>)}
      </select>
      <label htmlFor="match-amount">Reemborsament en euros</label>
      <input id="match-amount" name="amount" inputMode="decimal" defaultValue={editing ? editing.amountCents / 100 : ''} required />
      <button type="submit">{editing ? 'Desa l’assignació' : 'Assigna el cobrament'}</button>
    </form>}
    {matches.length > 0 && <ul className="record-list">{matches.map(row =>
      <li key={row.id}><span>{expenseLabel(expenses.find(item => item.id === row.expenseId))} · {formatMoney(summary.matched.get(row.id))}</span>
        <div className="form-actions"><button type="button" onClick={() => setEditing(row)}>Edita l’assignació</button>
          <button type="button" onClick={async () => {
            if (await apply(() => deleteMatch(personId, row.id))) setEditing(null)
          }}>Retira l’assignació</button></div>
      </li>)}</ul>}
  </section>
}
