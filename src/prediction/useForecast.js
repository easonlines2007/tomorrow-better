import { useState, useEffect } from 'react'
import { trialMode } from '../database.js'
import { readForecast } from './forecastStore.js'

export function useForecast(profile, today, authorized, weatherUpdate) {
  const [result, setResult] = useState(null)
  authorized = authorized && !trialMode
  // The demo card reports an already seeded snapshot. Its initial read
  // shouldn't restart the same forecast while the page is entering.
  const refresh = profile.weatherCityId === 'demo' ? null : weatherUpdate
  useEffect(() => {
    if (!authorized) return
    let active = true
    readForecast(profile.personId, today).then(estimate => {
      if (active) setResult({ profile, today, estimate })
    }).catch(() => { if (active) setResult({ profile, today, error: true }) })
    return () => { active = false }
  }, [profile, today, authorized, refresh])
  return authorized && result?.profile === profile && result.today === today ? result : null
}
