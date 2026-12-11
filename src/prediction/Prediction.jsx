import { useEffect, useState } from 'react'
import { shiftDay } from '../calendar.js'
import { estimateFatigue } from './model.js'
import { readPersonalBaseline } from './baselineStore.js'
import { predictionDirections } from './predictionText.js'
import TomorrowPlan from '../plans/TomorrowPlan.jsx'

const reasons = {
  'diary-disabled': 'Activa el diari de salut per calcular l’estimació.',
  'input-missing': 'Registra com et trobes avui a partir de les 18 h.',
  'input-evening-missing': 'Actualitza el registre d’avui a partir de les 18 h.',
  'input-fatigue-missing': 'Afegeix la puntuació de fatiga al registre d’avui.',
  'no-valid-pairs': 'Encara no hi ha parelles de registres de dies consecutius.',
  'below-minimum-pairs': 'Calen 28 parelles de registres de dies consecutius.',
  'single-label': 'Calen exemples de dies amb fatiga alta i de dies amb fatiga més baixa.',
}
const labels = { fatigue: 'Fatiga d’avui', sleep: 'Son d’ahir a la nit', stress: 'Estrès d’avui', temperatureC: 'Temperatura' }
const dateLabel = new Intl.DateTimeFormat('ca-ES', { dateStyle: 'long', timeZone: 'UTC' })

export default function Prediction({ profile, today, authorized, standalone = false }) {
  const [result, setResult] = useState(null)
  useEffect(() => {
    if (!authorized) return
    let active = true
    readPersonalBaseline(profile.personId).then(baseline => {
      if (active) setResult({ profile, today, estimate: estimateFatigue(baseline), weather: baseline.current?.weather?.status })
    }).catch(() => { if (active) setResult({ profile, today, error: true }) })
    return () => { active = false }
  }, [profile, today, authorized])
  const current = authorized && result?.profile === profile && result.today === today ? result : null
  const estimate = current?.estimate
  const day = estimate?.targetDay ?? shiftDay(today, 1)
  const Subheading = standalone ? 'h2' : 'h3'
  return <section className="feature-card prediction" aria-labelledby="prediction-heading">
    {standalone ? <h1 id="prediction-heading" className="route-heading">Previsió de fatiga</h1>
      : <h2 id="prediction-heading">Previsió de fatiga</h2>}
    <p><time dateTime={day}>{dateLabel.format(new Date(day + 'T12:00:00Z'))}</time></p>
    <div aria-live="polite">
      {estimate?.status === 'estimated' ? <>
        <Subheading>{predictionDirections[estimate.direction]}</Subheading>
        <p>Estimació de fatiga alta al vespre · {estimate.validPairCount} parelles de dies · {current.weather === 'used' ? 'Diari i temperatura' : 'Diari'}</p>
        {estimate.factors.length > 0 && <ul>{estimate.factors.slice(0, 2).map(factor =>
          <li key={factor.key}>{labels[factor.key]} · associació {factor.contribution > 0 ? 'a l’alça' : 'a la baixa'} en el càlcul</li>)}</ul>}
      </> : <>
        <Subheading>Encara estem recollint dades</Subheading>
        <p>{!authorized ? reasons['diary-disabled'] : current?.error ? 'No s’han pogut llegir els registres del perfil.'
          : estimate ? reasons[estimate.reason] : 'Carregant registres…'}</p>
        {estimate && <p>{estimate.validPairCount} parelles de dies disponibles</p>}
      </>}
    </div>
    <TomorrowPlan key={profile.personId + day + (profile.demo?.generation ?? 0)}
      personId={profile.personId} day={day} Heading={Subheading} />
  </section>
}
