import { useEffect, useState } from 'react'
import Home from './Home.jsx'
import ConsentSettings from './consent/ConsentSettings.jsx'
import { isConsentGranted } from './consent/permissions.js'
import CheckIn from './diary/CheckIn.jsx'
import History from './diary/History.jsx'
import { useHistory, useToday } from './diary/useHistory.js'
import { summarizeHistory } from './diary/history.js'
import { useProfiles } from './profiles/useProfiles.js'
import { usePage } from './usePage.js'
import Prediction from './prediction/Prediction.jsx'
import Ledger from './ledger/Ledger.jsx'
import Clinic from './sharing/Clinic.jsx'
import Research from './sharing/Research.jsx'
import { TrialCard, TrialResult, useCheckInTrial } from './demo/CheckInTrial.jsx'
import VoiceControl from './voice/VoiceControl.jsx'
import { voiceControlEnabled } from './voice/config.js'

const pageTitles = { permisos: 'Permisos i dades', registre: 'Registre d’avui', historial: 'Historial',
  previsio: 'Previsió de fatiga', comptes: 'Llibre de comptes', visita: 'Resum per a la visita',
  recerca: 'Recerca amb dades sintètiques' }

export default function App() {
  const profiles = useProfiles()
  const { active, opening } = profiles
  const page = usePage()
  const today = useToday(active)
  const authorized = !profiles.error && isConsentGranted(active, 'diary')
  const trial = useCheckInTrial(profiles, authorized, page)
  const history = useHistory(authorized && !trial?.intro && (!page || page === 'historial') ? active : null, today)
  const [notice, setNotice] = useState(null)
  const title = active?.name ?? (opening ? 'El meu diari' : 'El diari de la Laia')
  const pageTitle = trial?.intro ? 'Prova de registre' : active && pageTitles[page]
  useEffect(() => {
    document.title = [pageTitle, title, 'Demà, millor'].filter(Boolean).join(' · ')
  }, [pageTitle, title])
  useEffect(() => {
    if (opening) return
    window.scrollTo(0, 0)
    if (page || trial?.intro) setNotice(null)
    const heading = document.querySelector('main h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
  }, [page, opening, trial?.intro])
  useEffect(() => {
    if (page && !active && !opening && !profiles.error) window.location.replace('#')
  }, [page, active, opening, profiles.error])

  async function eraseCurrent(personId) {
    const next = await profiles.clear(personId)
    if (next) {
      setNotice({ personId: next.activePersonId, text: `S’ha esborrat ${active.name} d’aquest navegador.` })
      window.location.replace('#')
    }
  }

  const feedback = trial?.result && !trial.intro ? <TrialResult trial={trial} /> : null
  let content
  if (trial?.intro) {
    content = <TrialCard trial={trial} busy={profiles.busy} error={profiles.error} />
  } else if (active && page === 'permisos') {
    content = <ConsentSettings key={active.personId} profile={active} busy={profiles.busy} error={profiles.error}
      onToggle={profiles.toggle} onClear={eraseCurrent} onRetry={profiles.reload} />
  } else if (active && page === 'registre') {
    content = <CheckIn key={active.personId + ':' + (active.demo?.generation ?? 0)} profile={active}
      authorized={authorized} onReceipt={trial?.finish} feedback={feedback}
      onSaved={() => {
        setNotice({ personId: active.personId, text: 'Registre d’avui desat.' })
        profiles.refreshAfterSave()
      }} />
  } else if (active && page === 'historial') {
    content = <History key={active.personId} profile={active} authorized={authorized} today={today} history={history} />
  } else if (active && page === 'previsio') {
    content = <><a className="consent-back" href="#">Torna al quadern</a>
      <Prediction profile={active} today={today} authorized={authorized} standalone /></>
  } else if (active && page === 'comptes') {
    content = <Ledger key={active.personId} profile={active} today={today} onChange={profiles.refreshAfterSave}
      authorized={!profiles.error && isConsentGranted(active, 'ledger')} />
  } else if (active && page === 'visita') {
    content = <Clinic key={active.personId} profile={active} today={today} />
  } else if (active && page === 'recerca') {
    content = <Research key={active.personId} profile={active} />
  } else {
    content = <Home profiles={profiles} title={title} today={today} onDismissNotice={() => setNotice(null)}
      weekCount={history.records ? summarizeHistory(history.records, today, 7).weekCount : null}
      notice={notice && notice.personId === (active?.personId ?? null) ? notice.text : ''} />
  }

  return <>
    <header className="masthead">
      <div className="masthead-inner">
        <span className="brand"><img src="/quadern.svg" alt="" width="40" height="40" />Demà, millor</span>
        <span className="demo-label">{trial ? 'Prova sintètica' : 'Demo sintètica'}</span>
      </div>
    </header>
    <main className={active && voiceControlEnabled() ? 'with-voice-control' : undefined}>{!page && feedback}{content}</main>
    {active && !trial?.intro && voiceControlEnabled() &&
      <VoiceControl page={page} allowed={!profiles.error && isConsentGranted(active, 'assistant')} />}
  </>
}
