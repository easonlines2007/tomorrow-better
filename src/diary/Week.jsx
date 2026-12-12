import { t, localized } from '../language.js'
import { Icon } from '../Navigation.jsx'
import { weeklyStreak } from './history.js'
import './week.css'

const weekday = localized(Intl.DateTimeFormat, { weekday: 'short', timeZone: 'UTC' })
const date = localized(Intl.DateTimeFormat, { month: 'long', day: 'numeric', timeZone: 'UTC' })

function Spark() {
  return <svg className="streak-spark" viewBox="0 0 84 80" aria-hidden="true">
    <g fill="#e69a0d" className="sparkles">
      <path d="M12 9q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8M71 23q1 6 6 7-5 1-6 7-1-6-6-7 5-1 6-7M59 3l1.5 4L65 9l-4.5 1.5L59 15l-1.5-4.5L53 9l4.5-2Z"/>
      <circle cx="7" cy="38" r="2"/><circle cx="76" cy="53" r="2.5"/>
    </g>
    <path fill="#ed671d" d="M41 76C20 76 8 61 14 42c3-10 12-15 13-21q1-3 4 0l4 6c5-7 6-15 4-21q-1-4 3-2c13 7 17 21 17 30l4-4q2-2 3 2c13 22-1 44-25 44Z"/>
    <path fill="#ffa426" d="M41 72C20 71 14 53 24 40l6-8 4 6c8-7 13-15 13-22 8 9 9 21 6 28l9-5c7 15-1 33-21 33Z"/>
    <path fill="#ffdb58" d="M41 40c-5 6-15 10-15 19a16 13 0 0 0 32 0c0-7-6-16-17-19"/>
    <g fill="#4a2d1f">
      <ellipse cx="32.5" cy="50" rx="2.5" ry="3.7"/><ellipse cx="52.5" cy="50" rx="2.5" ry="3.7"/>
      <path d="M39 54q3.5 5.5 7 0" fill="none" stroke="#4a2d1f" strokeWidth="2.4" strokeLinecap="round"/>
    </g>
    <g fill="#f88548"><ellipse cx="27" cy="55" rx="4" ry="2.3"/><ellipse cx="58" cy="55" rx="4" ry="2.3"/></g>
  </svg>
}

function encouragement(days, savedToday, savedCount) {
  if (days === 7) return t('Tota la setmana. Molt bé!')
  if (!savedToday && days) return t('Un registre avui i la ratxa continua!')
  if (!savedToday) return savedCount ? t('Avui pots tornar-hi, al teu ritme.') : t('Comença amb el registre d’avui.')
  if (days === 6) return t('Només falta un dia per completar la setmana!')
  return days === 1 ? t('Bon començament! Fins demà.') : t('Dia a dia, vas fent camí!')
}

export default function Week({ rows, savedCount }) {
  const days = weeklyStreak(rows)
  const savedToday = !!rows.at(-1).answers
  const headline = !savedToday && days ? t('Últims 7 dies') + ' · ' + savedCount + '/7'
    : days === 0 ? t('Repte de 7 dies') : days === 1 ? t('Primer dia!') : t('{n} dies seguits').replace('{n}', days)
  return <a className="daily-card week" href="#historial">
    <div className="streak-heading">
      <Spark />
      <div>
        <h2>{headline}</h2>
        <p>{encouragement(days, savedToday, savedCount)}</p>
      </div>
      <Icon name="arrow" size={20} />
    </div>
    <div className="week-strip" role="group" aria-label={t('Últims 7 dies') + ' · ' + savedCount + ' / 7 ' + t('dies registrats')}>
      {rows.map(({ localDay, answers }, index) => {
        const day = new Date(localDay)
        const today = index === 6
        return <div key={localDay} className={answers ? 'recorded' : ''} style={{ '--day': index }}>
          <time dateTime={localDay} aria-current={today ? 'date' : undefined}
            aria-label={date.format(day) + ' · ' + (answers ? t('Desat') : t('Sense registre'))}>
            {weekday.format(day).replace('.', '')}
          </time>
          <span aria-hidden="true">
            {days === 7 && today
              ? <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
                <path d="m12 1 3.2 7 7.8 1-5.8 5.3L19 22l-7-4-7 4 1.8-7.7L1 9l7.8-1Z" />
              </svg>
              : answers ? <Icon name="check" size={19} /> : Number(localDay.slice(-2))}
          </span>
        </div>
      })}
    </div>
  </a>
}
