import Picker from '../Picker.jsx'
import { useState } from 'react'
import { t } from '../language.js'
import { formatCare, formatMoney } from './ledger.js'
import { dayDifference } from './timeline.js'
import { careValueCents } from './costTrend.js'
import './costTrend.css'

const series = {
  netCents: 'Cost net de la família',
  frontedCents: 'Avançat per la família',
  matchedCents: 'Reemborsat',
  spentCents: 'Despeses totals',
  careMinutes: 'Temps de cures',
}

function CareEstimate({ minutes }) {
  const [rate, setRate] = useState('')
  let estimate
  try {
    if (rate.trim()) estimate = formatMoney(careValueCents(minutes, rate))
  } catch {
    estimate = t('Import no vàlid.')
  }
  return <div className="feature-form">
    <label htmlFor="care-rate">{t('Valor orientatiu per hora de cures (€)')} · {formatCare(minutes)}</label>
    <input id="care-rate" inputMode="decimal" autoComplete="off" value={rate}
      onChange={event => setRate(event.target.value)} />
    {estimate && <output htmlFor="care-rate">{t('Valor estimat de les cures')} · {estimate}</output>}
    <small>{t('Opcional. No es desa ni se suma al cost net.')}</small>
  </div>
}

export default function CostTrend({ points, from, through }) {
  const [selected, setMetric] = useState(null)
  const last = points.at(-1)
  if (!last) return <p>{t('Encara no hi ha despeses ni cures en aquest període.')}</p>
  const metric = selected ?? (last.frontedCents ? 'netCents' : last.spentCents ? 'spentCents' : 'careMinutes')
  const start = from || points[0].day
  const days = dayDifference(start, through)
  const peak = points.reduce((max, point) => Math.max(max, point[metric]), 0)
  const format = metric === 'careMinutes' ? formatCare : formatMoney
  const x = day => days ? 400 * dayDifference(start, day) / days : 0
  const y = value => peak ? 112 * (1 - value / peak) : 112
  const path = points.map(row => 'H' + x(row.day) + 'V' + y(row[metric])).join('')
  return <section className="cost-trend" aria-labelledby="cost-heading">
    <h3 id="cost-heading">{t('Evolució del cost familiar')}</h3>

    <div className="feature-form">
      <label htmlFor="cost-metric">{t('Indicador acumulat')}</label>
      <Picker id="cost-metric" value={metric} onChange={event => setMetric(event.target.value)}>
        {Object.entries(series).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
      </Picker>
    </div>
    <figure>
      <figcaption aria-live="polite">{t('Màxim')} · {format(peak)} <strong>{t('Al final')} · {format(last[metric])}</strong></figcaption>
      <svg key={metric} viewBox="-6 -6 412 124" aria-hidden="true">
        <path d="M0 0H400 M0 56H400 M0 112H400" stroke="currentColor" opacity=".22" fill="none" />
        <path d={'M0 112' + path + 'H400V112Z'} fill="currentColor" opacity=".1" />
        <path d={'M0 112' + path + 'H400'} fill="none" stroke="currentColor" strokeWidth="3" />
        <circle cx="400" cy={y(last[metric])} r="5" fill="currentColor" />
      </svg>
      <div><time>{start}</time><time>{through}</time></div>
    </figure>
    <details>
      <summary>{t('Detall acumulat per data')}</summary>
      <p>{t('Imports acumulats des de la data inicial. El cost net només inclou avançaments vinculats, menys els reemborsaments assignats en la data de cobrament.')}</p>
      <ol className="record-list">{points.map(row =>
        <li key={row.day}><time>{row.day}</time><strong>{format(row[metric])}</strong></li>)}</ol>
    </details>
    {last.careMinutes > 0 && <CareEstimate minutes={last.careMinutes} />}
  </section>
}
