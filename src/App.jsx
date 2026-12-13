import { LanguageMenu } from './Picker.jsx'
import { t, language, setLanguage } from './language.js'
import { useEffect, useState } from 'react'
import WeatherCard from './weather/WeatherCard.jsx'
import Home from './Home.jsx'
import Intro from './Intro.jsx'
import { trialMode } from './database.js'
import './accessibility.css'
import ConsentSettings from './consent/ConsentSettings.jsx'
import { isConsentGranted } from './consent/permissions.js'
import CheckIn from './diary/CheckIn.jsx'
import History from './diary/History.jsx'
import { useHistory, useToday } from './diary/useHistory.js'
import { usePageMotion, revealPanel } from './motion.js'
import { Welcome, More, Tabs, tabIndexFor } from './Navigation.jsx'
import { useProfiles } from './profiles/useProfiles.js'
import { usePage } from './usePage.js'
import Prediction from './prediction/Prediction.jsx'
import Ledger from './ledger/Ledger.jsx'
import Clinic from './sharing/Clinic.jsx'
import Research from './sharing/Research.jsx'
import { TrialCard, TrialResult, useCheckInTrial } from './demo/CheckInTrial.jsx'
import VoiceControl from './voice/VoiceControl.jsx'
import { voiceControlEnabled } from './voice/config.js'

const pageTitles = { mes: 'Més', inici: 'Comença de zero', permisos: 'Permisos i dades', registre: 'Registre d’avui', historial: 'Historial',
  previsio: 'Previsió de fatiga', comptes: 'Llibre de comptes', visita: 'Resum per a la visita',
  recerca: 'Recerca amb dades sintètiques' }

export default function App() {
  const [assisted, setAssisted] = useState(() => {
    try { return !trialMode && localStorage.getItem('dema-large-controls') === 'on' }
    catch { return false }
  })
  function toggleAssistance() {
    setAssisted(!assisted)
    try { localStorage.setItem('dema-large-controls', assisted ? 'off' : 'on') }
    catch { /* The preference still works within this tab. */ }
  }
  const [lang, setLang] = useState(language)
  function toggleLanguage(next) {
    setLanguage(next)
    setLang(next)
  }
  const profiles = useProfiles()
  const { active, opening } = profiles
  const page = usePage()
  const [started, setStarted] = useState(() => {
    try { return localStorage.getItem('dema-started') === 'yes' } catch { return false }
  })
  const choosing = !trialMode && !opening && (!active || page === 'inici' || !started)
  const today = useToday(active)
  const authorized = !profiles.error && isConsentGranted(active, 'diary')
  const trial = useCheckInTrial(profiles, authorized, page)
  const history = useHistory(authorized && !choosing && !trial?.intro && (!page || page === 'historial') ? active : null, today)
  const [weatherUpdate, setWeatherUpdate] = useState(null)
  const [notice, setNotice] = useState(null)
  const title = choosing ? t('El meu diari') : t(active?.name)
  const pageTitle = choosing ? null : trial?.intro ? t('Prova de registre') : active && t(pageTitles[page])
  useEffect(() => {
    document.title = [pageTitle, title, 'Demà, millor'].filter(Boolean).join(' · ')
  }, [pageTitle, title])
  const route = opening ? null : choosing ? 'inici' : trial?.intro ? 'trial' : page
  const main = usePageMotion(route, tabIndexFor(page), active?.personId, trialMode)
  useEffect(() => {
    if (page || trial?.intro) setNotice(null)
  }, [page, trial?.intro])
  useEffect(() => {
    if (page && !active && !opening && !profiles.error) window.location.replace('#')
  }, [page, active, opening, profiles.error])

  function resume() {
    try { localStorage.setItem('dema-started', 'yes') } catch { /* Session only */ }
    window.location.replace('#')
    setStarted(true)
    setNotice(null)
    setWeatherUpdate(null)
  }

  async function enter(operation) {
    if (await operation()) resume()
  }

  async function eraseCurrent(personId) {
    const next = await profiles.clear(personId)
    if (next) {
      setNotice({ personId: next.activePersonId, text: `${t('S’ha esborrat')} ${t(active.name)} ${t('d’aquest navegador.')}` })
      window.location.replace(next.activePersonId && !trialMode ? '#inici' : '#')
    }
  }

  const feedback = trial?.result && !trial.intro ? <TrialResult trial={trial} /> : null
  let content
  if (trial?.intro) {
    content = <TrialCard trial={trial} busy={profiles.busy} error={profiles.error} />
  } else if (opening) {
    content = <p className="reading-status" role="status">{t('Carregant els perfils locals…')}</p>
  } else if (choosing) {
    content = <Welcome profiles={profiles} enter={enter} resume={resume} />
  } else if (active && page === 'mes') {
    content = <More key={active.personId} profiles={profiles} enter={enter} assisted={assisted} toggleAssistance={toggleAssistance} />
  } else if (active && page === 'permisos') {
    content = <ConsentSettings key={active.personId} profile={active} busy={profiles.busy} error={profiles.error}
      onToggle={profiles.toggle} onClear={eraseCurrent} onRetry={profiles.reload} />
  } else if (active && page === 'registre') {
    content = <CheckIn key={active.personId + ':' + (active.demo?.generation ?? 0)} profile={active}
      consent={{ busy: profiles.busy, error: profiles.error, enable: () => profiles.toggle(active.personId, 'assistant', true) }}
      assisted={assisted} authorized={authorized} onReceipt={trial?.finish} feedback={feedback}
      onSaved={() => {
        setNotice({ personId: active.personId, text: 'Registre d’avui desat.' })
        profiles.refreshAfterSave()
      }} />
  } else if (active && page === 'historial') {
    content = <History key={active.personId} profile={active} authorized={authorized} today={today} history={history} busy={profiles.busy} advance={() => profiles.advanceDemo(active.personId)} />
  } else if (active && page === 'previsio') {
    content = <Prediction key={active.personId} profile={active} today={today} authorized={authorized} weatherUpdate={weatherUpdate}>
      {authorized && !isConsentGranted(active, 'weather') && <a className="consent-back" href="#permisos">{t('Activa el temps de la ciutat')}</a>}
      {authorized && isConsentGranted(active, 'weather') &&
        <WeatherCard key={active.personId} onWeather={setWeatherUpdate} profile={active}
          busy={profiles.busy} chooseCity={profiles.chooseCity} />}
    </Prediction>
  } else if (active && page === 'comptes') {
    content = <Ledger key={active.personId} profile={active} today={today} onChange={profiles.refreshAfterSave}
      authorized={!profiles.error && isConsentGranted(active, 'ledger')} />
  } else if (active && page === 'visita') {
    content = <Clinic key={active.personId} profile={active} today={today} />
  } else if (active && page === 'recerca') {
    content = <Research key={active.personId} profile={active} />
  } else if (active) {
    content = <>
      <Home profile={active} today={today} history={history} authorized={authorized} weatherUpdate={weatherUpdate}
        notice={notice?.personId === active.personId ? notice.text : ''} />
      {authorized && isConsentGranted(active, 'weather') && active.weatherCityId !== 'demo' &&
        <WeatherCard compact profile={active} key={active.personId} onWeather={setWeatherUpdate} />}
    </>
  }
  const showTabs = active && !choosing && !opening && !trialMode
  const showVoice = showTabs && voiceControlEnabled()
  return <>
    {!trialMode && <Intro />}
    <header className="masthead">
      <div className="masthead-inner">
        <LanguageMenu lang={lang} change={toggleLanguage} />
        {trial ? <span className="demo-label">{t('Prova sintètica')}</span> :
          showTabs && <a className="identity" href="#inici">{active.demo ? t('Demo') + ' · ' : ''}{t(active.name)}</a>}

      </div>
    </header>
    <main ref={main} onClick={revealPanel} className={[assisted && 'large-controls', choosing && 'first-visit', showTabs && 'notebook', showVoice && 'with-voice-control'].filter(Boolean).join(' ')}>
      {!page && feedback}{content}
    </main>
    {showTabs && <Tabs page={page} assisted={assisted} />}
    {showVoice && <VoiceControl key={lang} allowed={!profiles.error && isConsentGranted(active, 'assistant')} />}
  </>
}
