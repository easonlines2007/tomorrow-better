import Picker from './Picker.jsx'
import { focusPage } from './motion.js'
import { t } from './language.js'
import { useRef, useState } from 'react'
import cover from './assets/diari.webp'

const paths = {
  today: ['M2.5 10 10.7 3a2 2 0 0 1 2.6 0l8.2 7M4.5 8.5v10.6q0 1.9 2 1.9h11q2 0 2-1.9V8.5', 'M9.5 21v-6a2.5 2.5 0 0 1 5 0v6'],
  forecast: ['M2.5 18h19M7 21.5h10', 'M6.5 14.5a5.5 5.5 0 1 1 11 0Z', 'M12 2v2.5M3.3 5.8l1.8 1.8m15.6-1.8-1.8 1.8M1.5 14H3m18 0h1.5'],
  history: ['M3 21h18', 'M5 16v-6', 'M12 16V3', 'M19 16V7'],
  wallet: ['M20 8H5.5a2 2 0 0 1-.5-4L17 2v6M3.5 6v12.5a2.5 2.5 0 0 0 2.5 2.5h14V8', 'M21 12h-5a2.5 2.5 0 0 0 0 5h5Z'],
  more: ['M4.5 3h4Q10 3 10 4.5v4Q10 10 8.5 10h-4Q3 10 3 8.5v-4Q3 3 4.5 3Z', 'M14 6.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0', 'M3 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 0 0-7 0', 'M15.5 14h4q1.5 0 1.5 1.5v4q0 1.5-1.5 1.5h-4q-1.5 0-1.5-1.5v-4q0-1.5 1.5-1.5Z'],
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM3 10h18M8 3v4m8-4v4M8 15h1m5 0h1',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  book: 'M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1 0-4h12M5 5v14m4-16v14m3-9h4',
  play: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM10 8l6 4-6 4Z',
  pen: 'M4 16 17 3l4 4L8 20l-5 1ZM14 6l4 4M13 21h8',
  switch: 'M3 7h17l-4-4M21 17H4l4 4',
  privacy: 'M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z M8 12l3 3 5-6',
  report: 'M9 4H5v17h14V4h-4M9 2h6v5H9ZM9 12h6m-6 4h4',
  access: 'M14 4a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM3 8l9 2 9-2M12 10v4m-5 8 5-8 5 8',
  fatigue: 'M4 6h13q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V8q0-2 2-2ZM22 10v4M6 10v4m4-4v4',
  stress: 'M2 8q2-3 5 0t5 0 5 0 5 0M2 13q2-3 5 0t5 0 5 0 5 0M2 18q2-3 5 0t5 0 5 0 5 0',
  symptoms: 'M4 13Q-1 6 6 3.5q3-1 6 2 3-3 6-2 7 2.5 2 9.5l-8 8-5-5M2 12h5l2-4 3 8 2-4h3',
  watch: 'M9 5l1-3h4l1 3m0 14-1 3h-4l-1-3M5 9q0-4 4-4h6q4 0 4 4v6q0 4-4 4H9q-4 0-4-4ZM12 9v3l2 1',
  changes: 'M3 6h12m-12 6h8m-8 6h10m5-9v8m-4-4h8',
  check: 'm4 12 5 5L20 6',
}
export function Icon({ name, size = 23 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {[paths[name]].flat().map((d, index) => <path key={index} d={d} />)}
  </svg>
}

const tabs = [
  ['', 'today', 'Avui'], ['previsio', 'forecast', 'Previsió'], ['historial', 'history', 'Historial'],
  ['comptes', 'wallet', 'Despeses'], ['mes', 'more', 'Més'],
]
export function tabIndexFor(page) {
  const index = tabs.findIndex(([id]) => id === (page === 'registre' ? '' : page))
  return index < 0 ? tabs.length - 1 : index
}

function Tab({ id, icon, label, selected, current }) {
  // Remount just the drawing so a repeat tap replays it without losing link focus.
  const [tap, setTap] = useState(0)
  function activate(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
    setTap(count => count + 1)
    if (current) {
      event.preventDefault()
      focusPage(true)
    }
  }
  return <a href={'#' + id} data-icon={icon} data-tapped={tap > 0 || undefined}
    onClick={activate} aria-current={selected ? 'page' : undefined}>
    <Icon key={tap} name={icon} /><span>{t(label)}</span>
  </a>
}

export function Tabs({ page, assisted }) {
  const active = tabIndexFor(page)
  return <nav className={'tabs' + (assisted ? ' expanded' : '')} aria-label={t('Navegació principal')}>
    <div style={{ '--selected': active }}>
      <span className="tab-indicator" aria-hidden="true" />
      {tabs.map(([id, icon, label], index) => <Tab key={id} id={id} icon={icon} label={label}
        selected={active === index} current={page === id} />)}
    </div>
  </nav>
}

export function Welcome({ profiles, enter, resume }) {
  const { active, busy, error, reload } = profiles
  return <section className="welcome">
    <div className="welcome-copy">
      <h1>{t('Com vols')} <em>{t('començar?')}
        <svg viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden="true">
          <path fill="#f3bc47" d="M1 14Q120 -9 295 9L299 14Q138 3 7 18Z" />
        </svg>
      </em></h1>
      <div className="mode-list">
        <button type="button" disabled={busy || !!error} onClick={() => enter(profiles.create)}>
          <span className="mode-icon"><Icon name="book" size={27} /></span>
          <span><strong>{t('Comença de zero')}</strong>{t('Activa un diari buit en aquest dispositiu.')}</span>
          <Icon name="arrow" />
        </button>
        <button type="button" disabled={busy || !!error} onClick={() => enter(profiles.present)}>
          <span className="mode-icon"><Icon name="play" size={28} /></span>
          <span><strong>{t('Demo d’en Marc')}</strong>{t('Diari, temps i despeses simulats.')}</span>
          <Icon name="arrow" />
        </button>
      </div>
      {active && <button className="resume" disabled={busy} onClick={resume}>{t('Torna al meu diari')}</button>}
      {error && <p role="alert">{t(error)} <button onClick={reload}>{t('Torna-ho a provar')}</button></p>}
    </div>
    <div className="welcome-art" aria-hidden="true">
      <img src={cover} alt="" width="1080" height="720" />
      <svg viewBox="0 0 80 80" fill="none" stroke="#25533f" strokeWidth="5" strokeLinecap="round">
        <path d="m8 50 26 5M24 17l23 20M63 6l-1 21"/>
      </svg>
    </div>
  </section>
}

export function More({ profiles, assisted, toggleAssistance, enter }) {
  const { active, busy, error } = profiles
  const dialog = useRef(null)
  const [reset, setReset] = useState(false)
  const other = profiles.profiles.filter(item => item.personId !== active.personId)
  return <section className="more">
    <h1>{t('Més')}</h1>
    <div className="menu-list">
      <a href="#visita"><Icon name="report" />{t('Resum per a la visita')}<Icon name="arrow" /></a>
      <a href="#permisos"><Icon name="privacy" />{t('Permisos i dades')}<Icon name="arrow" /></a>
      <button aria-pressed={assisted} onClick={toggleAssistance}><Icon name="access" />
        {t('Controls grans i registre amb un botó')}<span className="track" /></button>
      {active.demo && <a href="#recerca"><Icon name="history" />{t('Recerca amb dades sintètiques')}<Icon name="arrow" /></a>}
    </div>
    <h2>{t('El meu diari')}</h2>
    <div className="menu-list">
      <a href="#inici"><Icon name="switch" />{t('Canvia de diari')}<Icon name="arrow" /></a>
      {other.length > 0 && <label><Icon name="book" />{t('Obre un diari desat')}
        <Picker value="" disabled={busy} onChange={event => {
          const id = event.target.value
          if (id) enter(() => profiles.select(id))
        }}>
          <option value="">{t('Tria')}</option>
          {other.map(item => <option key={item.personId} value={item.personId}>
            {t(item.name)}{item.demo && !item.demo.presentation ? ' · ' + t('Arxiu') : ''}
          </option>)}
        </Picker>
      </label>}
      {active.demo?.presentation && <button disabled={busy} onClick={() => dialog.current.showModal()}>
        <Icon name="play" />{t('Restableix la demo d’en Marc')}</button>}
    </div>
    {reset && <p role="status">{t('Escenari restablert.')}</p>}
    {error && <p role="alert">{t(error)} <button onClick={profiles.reload}>{t('Torna-ho a provar')}</button></p>}
    <dialog className="consent-dialog" ref={dialog} aria-labelledby="reset-title">
      <h2 id="reset-title">{t('Vols restablir')} Marc?</h2>
      <p>{t('Es perdran els canvis fets a l’escenari i tornaràs a la data inicial. Es conservaran els teus permisos.')}</p>
      <div className="consent-dialog-actions">
        <button autoFocus onClick={() => dialog.current.close()}>{t('Cancel·la')}</button>
        <button disabled={busy} onClick={async () => {
          dialog.current.close()
          if (await profiles.resetDemo(active.personId)) setReset(true)
        }}>{t('Confirma el restabliment')}</button>
      </div>
    </dialog>
  </section>
}
