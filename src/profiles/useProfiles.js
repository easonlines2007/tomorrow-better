import { useCallback, useEffect, useRef, useState } from 'react'
import { clearProfile, createProfile, loadProfiles, selectProfile, setConsent } from './profileStore.js'
import { openPresentation, advanceDemoDay, prepareCheckInTrial, resetDemo } from '../demo/demoStore.js'
import { selectWeatherCity } from '../weather/weatherStore.js'
import { profileChannel } from '../database.js'

export function useProfiles() {
  const [snapshot, setSnapshot] = useState(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const latestRequest = useRef(0)
  const channel = useRef(null)

  const run = useCallback(async (operation, ...args) => {
    const request = ++latestRequest.current
    setBusy(true)
    setError('')
    try {
      const next = await operation(...args)
      if (request === latestRequest.current) setSnapshot(next)
      if (operation !== loadProfiles) channel.current?.postMessage('changed')
      return next
    } catch (cause) {
      if (request === latestRequest.current) {
        setError(cause?.name === 'BlockedError'
          ? 'Tanca les altres pestanyes del quadern per actualitzar els perfils.'
          : cause?.name === 'InvalidStateError' || cause?.name === 'NotFoundError'
            ? 'El perfil ha canviat. Torna a carregar els perfils abans de continuar.'
            : 'No s’ha pogut accedir als perfils locals. Comprova que el navegador permet desar dades.')
      }
    } finally {
      if (request === latestRequest.current) setBusy(false)
    }
  }, [])

  useEffect(() => {
    const reload = () => run(loadProfiles)
    const onVisible = () => { if (!document.hidden) reload() }
    try {
      if ('BroadcastChannel' in window) {
        channel.current = new BroadcastChannel(profileChannel)
        channel.current.onmessage = reload
      }
    } catch {
      // Restricted contexts can still refresh the selection when the tab becomes visible.
    }
    document.addEventListener('visibilitychange', onVisible)
    reload()
    return () => {
      latestRequest.current++
      channel.current?.close()
      channel.current = null
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [run])

  return {
    profiles: snapshot?.profiles ?? [],
    active: snapshot?.profiles.find(profile => profile.personId === snapshot.activePersonId),
    opening: !snapshot && busy,
    busy,
    error,
    reload: () => run(loadProfiles),
    create: () => run(createProfile, { startDiary: true }),
    present: () => run(openPresentation),
    select: personId => run(selectProfile, personId),
    toggle: (personId, purpose, enabled) => run(setConsent, personId, purpose, enabled),
    clear: personId => run(clearProfile, personId),
    advanceDemo: personId => run(advanceDemoDay, personId),
    resetDemo: personId => run(resetDemo, personId),
    prepareTrial: () => run(prepareCheckInTrial),
    chooseCity: (personId, cityId) => run(selectWeatherCity, personId, cityId),
    refreshAfterSave: () => {
      channel.current?.postMessage('changed')
      return run(loadProfiles)
    },
  }
}
