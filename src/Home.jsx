import cover from './assets/diari.webp'
import ProfilePanel from './profiles/ProfilePanel.jsx'
import DemoLibrary from './demo/DemoLibrary.jsx'
import WeatherCard from './weather/WeatherCard.jsx'
import { isConsentGranted } from './consent/permissions.js'
import Prediction from './prediction/Prediction.jsx'

function Note({ icon, title, children }) {
  return (
    <details className="note">
      <summary>
        <span className="note-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {icon}
          </svg>
        </span>
        {title}
        <span className="toggle" aria-hidden="true" />
      </summary>
      <p>{children}</p>
    </details>
  )
}

export default function Home({ profiles, title, today, notice, onDismissNotice, weekCount }) {
  const { active, opening } = profiles
  return <>
    {notice && <p className="home-notice" role="status">{notice}</p>}
    <section className="cover" aria-labelledby="cover-title">
      <div className="cover-copy" aria-live="polite" aria-busy={opening}>
        <p className="genre">Quadern de benestar</p>
        <h1 id="cover-title">{active || opening ? <em>{title}</em> : <>El diari de <em>la Laia.</em></>}</h1>
        {active ? (
          <p className="intro">{active.demo ? 'Data de la demo' : 'Data de creació'} <time dateTime={active.demo ? today : active.createdDay}>
            {(active.demo ? today : active.createdDay).split('-').reverse().join('/')}
          </time></p>
        ) : (
          <p className="intro">{opening ? 'Carregant els perfils locals…' : 'Una mirada al dia a dia amb esclerosi múltiple a través d’un personatge fictici.'}</p>
        )}
        {active && <div className="diary-links">
          <a className="primary-link" href="#registre">Registre d’avui</a>
          <a className="consent-back" href="#historial">Historial</a>
          <a className="consent-back" href="#comptes">Llibre de comptes</a>
          <a className="consent-back" href="#visita">Resum per a la visita</a>
          <a className="consent-back" href="#recerca">Recerca amb dades sintètiques</a>
        </div>}
        {weekCount != null && <p className="week-count">Dies registrats aquesta setmana · {weekCount}</p>}
      </div>
      <img className="cover-art" src={cover} width="1080" height="720"
        alt="Il·lustració d’un quadern taronja amb un llapis blau i una branca entre les pàgines." />
    </section>
    {active && <Prediction profile={active} today={today}
      authorized={!profiles.error && isConsentGranted(active, 'diary')} />}
    <ProfilePanel {...profiles}
      create={() => { onDismissNotice(); return profiles.create() }}
      select={id => { onDismissNotice(); return profiles.select(id) }} />
    <DemoLibrary profiles={profiles} onChange={onDismissNotice} />
    {!profiles.error && isConsentGranted(active, 'weather') &&
      <WeatherCard key={active.personId} profile={active} busy={profiles.busy} chooseCity={profiles.chooseCity} />}
    <section className="notes" aria-labelledby="notes-title">
      <h2 id="notes-title">Sobre el quadern</h2>
      <div className="note-list">
        <Note title="Qui és la Laia?" icon={<>
          <circle cx="12" cy="8" r="3.5" />
          <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
        </>}>
          La Laia és el personatge fictici de la portada de demostració. Vol entendre com varia el seu benestar i com organitzar-se per a l’endemà.
        </Note>
        <Note title="D’on surten les dades?" icon={<>
          <path d="m3 8 9-4.5L21 8l-9 4.5zM3 12l9 4.5 9-4.5M3 16l9 4.5 9-4.5" />
        </>}>
          Les dades sintètiques són exemples inventats per a la demostració. Pots explorar el quadern sense crear cap compte ni introduir dades personals.
        </Note>
      </div>
    </section>
  </>
}
