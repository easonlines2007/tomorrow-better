import Picker from '../Picker.jsx'
import { t, localized } from '../language.js'
import { useEffect, useState } from 'react'
import { readWeatherAt, updateCityWeather, weatherConsentRevision } from './weatherStore.js'
import { CITIES, isFreshWeather } from './openMeteo.js'
import { selectedCity } from './snapshot.js'
import './weather.css'

const formatNumber = localized(Intl.NumberFormat, { maximumFractionDigits: 1 })
const measures = [
  ['temperatureC', 'Temperatura', '°C'],
  ['relativeHumidityPct', 'Humitat relativa', '%'],
  ['surfacePressureHpa', 'Pressió en superfície', 'hPa'],
  ['daylightHours', 'Hores de llum', 'h'],
  ['maxSixHourChangeC', 'Canvi màxim en 6 h', '°C'],
]

function Readout({ snapshot, city }) {
  const formatTime = localized(Intl.DateTimeFormat, { timeZone: city.timeZone ?? 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' })
  return <>
    <dl className="weather-measures">
      {measures.map(([key, label, unit]) => <div key={key}>
        <dt>{t(label)}</dt>
        <dd>{Number.isFinite(snapshot[key]) ? <>{formatNumber.format(snapshot[key])} <small>{t(unit)}</small></> : t('Sense dades')}</dd>
      </div>)}
    </dl>
    {snapshot.tomorrow && <details>
      <summary>{t('Previsió per a demà a les 18 h')} · {snapshot.tomorrow.day}</summary>
      <dl className="weather-measures">{measures.map(([key, label, unit]) =>
        <div key={key}><dt>{t(label)}</dt><dd>{Number.isFinite(snapshot.tomorrow[key])
          ? formatNumber.format(snapshot.tomorrow[key]) + ' ' + unit : t('Sense dades')}</dd></div>)}</dl>
    </details>}
    <p className="weather-caption">{t("El canvi màxim compara hores separades per 6 h durant les darreres 24 h.")}</p>
    <div className="weather-times">
      <p>{t("Hora local de les dades ·")} <time dateTime={snapshot.validAt}>{formatTime.format(new Date(snapshot.validAt))}</time></p>
      <p>{t("Disponibles des de ·")} <time dateTime={snapshot.availableAt}>{formatTime.format(new Date(snapshot.availableAt))}</time></p>
    </div>
  </>
}

function failureText(cause) {
  if (!navigator.onLine) return t('Sense connexió.')
  if (cause?.name === 'TimeoutError') return t('S’ha esgotat el temps d’espera.')
  if (cause?.name === 'DataError') return t('El servei no ha retornat dades vàlides.')
  return t('No s’ha pogut actualitzar el temps.')
}

function WeatherFeed({ personId, city, demo, onWeather, compact }) {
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
          setResult({ snapshot, phase: 'error', message: t('Sense connexió.') })
          return
        }
        if (!demo && (request.force || !isFreshWeather(snapshot) || snapshot.daylightHours == null || !snapshot.tomorrow)) {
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
  useEffect(() => {
    if (phase !== 'loading') onWeather(result)
  }, [result, phase, onWeather])
  if (compact) return snapshot ? <a className="compact-weather" href="#previsio">
    {t(city.name)} · {formatNumber.format(snapshot.temperatureC)} °C · Open-Meteo{phase === 'error' || !isFreshWeather(snapshot) ? ' · ' + t('Memòria cau') : ''}
  </a> : null
  let status = t('No disponible')
  if (demo && snapshot) status = t('Mostra sintètica')
  else if (snapshot && !isFreshWeather(snapshot)) status = t('Memòria cau antiga')
  else if (snapshot) status = phase === 'ready' ? t('Al dia') : t('Memòria cau')
  else if (phase === 'loading') status = t('Carregant…')
  return <>
    <p className="weather-source" role="status">{t(city.name)} · {!demo && 'Open-Meteo · '}{t(status)}</p>
    {message && <p className="weather-message">{t(message)}</p>}
    {snapshot && <Readout snapshot={snapshot} city={city} />}
    {!demo && <div className="weather-actions">
      <button type="button" disabled={phase === 'loading'} onClick={() => setRequest({ force: true })}>
        {phase === 'loading' ? t('Actualitzant…') : t('Actualitza ara')}
      </button>
      <a href="https://open-meteo.com/" rel="noreferrer">{t("Model horari d’Open-Meteo")}</a>
    </div>}
    {demo && phase === 'error' && <button onClick={() => setRequest({ force: false })}>{t("Torna-ho a provar")}</button>}
  </>
}

export default function WeatherCard({ profile, busy, chooseCity, onWeather, compact }) {
  const demo = selectedCity(profile) === 'demo'
  const city = demo ? CITIES[0] : CITIES.find(item => item.id === selectedCity(profile))
  const revision = demo ? profile.demo.generation : profile.weatherCityRevision
  if (compact) return city ? <WeatherFeed compact key={city.id + revision} personId={profile.personId}
    city={city} demo={demo} onWeather={onWeather} /> : null
  return <section className="weather-card" aria-labelledby="weather-title">
    <h2 id="weather-title">{t("Temps de la ciutat")}</h2>
    <label className="weather-city">{t("Ciutat")}
      <Picker value={selectedCity(profile) ?? ''} disabled={busy}
        onChange={event => chooseCity(profile.personId, event.target.value || null)}>
        {profile.demo ? <option value="demo">{t("Barcelona · Mostra sintètica")}</option> : <option value="">{t("Tria una ciutat")}</option>}
        {CITIES.map(item => <option key={item.id} value={item.id}>{t(item.name)}</option>)}
      </Picker>
    </label>
    {profile.demo && !demo && <p className="weather-caption">{t("Temps actual aplicat a la fatiga de la demo. La data del diari és simulada.")}</p>}
    {city ? <WeatherFeed key={`${city.id}/${revision}/${weatherConsentRevision(profile)}`}
      personId={profile.personId} city={city} demo={demo} onWeather={onWeather} />
      : <p>{t("Tria una ciutat per consultar el temps del seu centre.")}</p>}
  </section>
}
