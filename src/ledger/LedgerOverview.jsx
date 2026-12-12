import { t, localized } from '../language.js'
import { formatCare, formatMoney } from './ledger.js'

const percent = localized(Intl.NumberFormat, { style: 'percent', maximumFractionDigits: 1 })

export default function LedgerOverview({ summary, amountCents }) {
  const { frontedCents, netCents, matchedCents, unmatchedCents, careMinutes } = summary
  const share = frontedCents ? matchedCents / frontedCents : 0
  return <section aria-label={t('Resum')} className="cost-overview">
    {frontedCents > 0 && <div className="ledger-balance">
      <dl className="ledger-net">
        <div><dt>{t('Cost net de la família')}</dt><dd>{formatMoney(netCents)}</dd></div>
        <div className="paid-share">
          <dt>{t('Recuperat')}</dt>
          <dd>
            <svg viewBox="0 0 80 80" aria-hidden="true">
              <circle cx="40" cy="40" r="36" />
              <circle cx="40" cy="40" r="36" pathLength="100" strokeDasharray={100 * share + ' 100'} />
            </svg>
            {percent.format(share)}
          </dd>
        </div>
      </dl>
      <dl className="ledger-pair">
        <div><dt>{t('Avançat per la família')}</dt><dd>{formatMoney(frontedCents)}</dd></div>
        <div><dt>{t('Reemborsat')}</dt><dd>{formatMoney(matchedCents)}</dd></div>
      </dl>
      {amountCents !== frontedCents && <p>{t('El cost net només inclou les despeses vinculades a un ajut.')}</p>}
    </div>}
    <dl className="ledger-pair ledger-sum">
      <div><dt>{t('Despeses totals')}</dt><dd>{formatMoney(amountCents)}</dd></div>
      <div><dt>{t('Temps de cures')}</dt><dd>{formatCare(careMinutes)}</dd></div>
      {unmatchedCents > 0 && <div className="unmatched"><dt>{t('Ajuts sense assignar')}</dt><dd>{formatMoney(unmatchedCents)}</dd></div>}
    </dl>
    {!frontedCents && amountCents > 0 && <p>{t('Vincula les despeses a un ajut per veure el cost net.')}</p>}
  </section>
}
