import { useEffect, useState } from 'react'
import { readWeatherAt, updateCityWeather, weatherConsentRevision } from './weatherStore.js'
import { CITIES, isFreshWeather } from './openMeteo.js'
import './weather.css'

const formatTime = new Intl.DateTimeFormat('ca-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' })
const formatNumber = new Intl.NumberFormat('ca-ES', { maximumFractionDigits: 1 })
const measures = [
  ['temperatureC', 'Temperatura', '°C'],
  ['relativeHumidityPct', 'Humitat relativa', '%'],
  ['surfacePressureHpa', 'Pressió en superfície', 'hPa'],
  ['maxSixHourChangeC', 'Canvi màxim en 6 h', '°C'],
]

function Readout({ snapshot }) {
  return <>
    <dl className="weather-measures">
      {measures.map(([key, label, unit]) => <div key={key}>
        <dt>{label}</dt>
        <dd>{Number.isFinite(snapshot[key]) ? <>{formatNumber.format(snapshot[key])} <small>{unit}</small></> : 'Sense dades'}</dd>
      </div>)}
    </dl>
    <p className="weather-caption">El canvi màxim compara hores separades per 6 h durant les darreres 24 h.</p>
    <div className="weather-times">
      <p>Hora de les dades · <time dateTime={snapshot.validAt}>{formatTime.format(new Date(snapshot.validAt))}</time></p>
      <p>Disponibles des de · <time dateTime={snapshot.availableAt}>{formatTime.format(new Date(snapshot.availableAt))}</time></p>
    </div>
  </>
}

function failureText(cause) {
  if (!navigator.onLine) return 'Sense connexió.'
  if (cause?.name === 'TimeoutError') return 'S’ha esgotat el temps d’espera.'
  if (cause?.name === 'DataError') return 'El servei no ha retornat dades vàlides.'
  return 'No s’ha pogut actualitzar el temps.'
}

function WeatherFeed({ personId, city, demo }) {
  const [result, setResult] = useState({ phase: 'loading', snapshot: null })
  const [request, setRequest] = useState({ force: false })
  useEffect(() => {
    if (demo) return
    const check = () => { if (!document.hidden) setRequest({ force: false }) }
    const onConnection = () => setRequest({ force: true })
    const timer = window.setInterval(check, 15 * 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', onConnection)
    window.addEventListener('offline', onConnection)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', onConnection)
      window.removeEventListener('offline', onConnection)
    }
  }, [demo])
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    async function refresh() {
      let snapshot = null
      try {
        snapshot = await readWeatherAt(personId)
        if (signal.aborted) return
        if (!demo && !navigator.onLine) {
          setResult({ snapshot, phase: 'error', message: 'Sense connexió.' })
          return
        }
        if (!demo && (request.force || !isFreshWeather(snapshot))) {
          setResult({ snapshot, phase: 'loading' })
          const stored = await updateCityWeather(personId, city.id, { signal })
          if (signal.aborted) return
          snapshot = stored ? await readWeatherAt(personId) : null
        }
        if (!signal.aborted) setResult({ snapshot, phase: 'ready' })
      } catch (cause) {
        if (!signal.aborted) setResult({ snapshot, phase: 'error', message: failureText(cause) })
      }
    }
    refresh()
    return () => controller.abort()
  }, [personId, city, demo, request])

  const { snapshot, phase, message } = result
  let status = 'No disponible'
  if (demo && snapshot) status = 'Mostra sintètica'
  else if (snapshot && !isFreshWeather(snapshot)) status = 'Memòria cau antiga'
  else if (snapshot) status = phase === 'ready' ? 'Al dia' : 'Memòria cau'
  else if (phase === 'loading') status = 'Carregant…'
  return <>
    <p className="weather-source" role="status">{city.name} · {status}</p>
    {message && <p className="weather-message">{message}</p>}
    {snapshot && <Readout snapshot={snapshot} />}
    {!demo && <div className="weather-actions">
      <button type="button" disabled={phase === 'loading'} onClick={() => setRequest({ force: true })}>
        {phase === 'loading' ? 'Actualitzant…' : 'Actualitza ara'}
      </button>
      <a href="https://open-meteo.com/" rel="noreferrer">Model horari d’Open-Meteo</a>
    </div>}
    {demo && phase === 'error' && <button onClick={() => setRequest({ force: false })}>Torna-ho a provar</button>}
  </>
}

export default function WeatherCard({ profile, busy, chooseCity }) {
  const demo = Boolean(profile.demo)
  const city = demo ? CITIES[0] : CITIES.find(item => item.id === profile.weatherCityId)
  const revision = demo ? profile.demo.generation : profile.weatherCityRevision
  return <section className="weather-card" aria-labelledby="weather-title">
    <h2 id="weather-title">Temps de la ciutat</h2>
    {!demo && <label className="weather-city">Ciutat
      <select value={city?.id ?? ''} disabled={busy}
        onChange={event => chooseCity(profile.personId, event.target.value || null)}>
        <option value="">Tria una ciutat</option>
        {CITIES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </label>}
    {city ? <WeatherFeed key={`${city.id}/${revision}/${weatherConsentRevision(profile)}`}
      personId={profile.personId} city={city} demo={demo} />
      : <p>Tria una ciutat per consultar el temps del seu centre.</p>}
  </section>
}
