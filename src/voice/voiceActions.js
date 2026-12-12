import { useEffect, useRef, useSyncExternalStore } from 'react'

// A voice command can ask a part of the page to start a task ("start the
// check-in", "record a note"). The part may not be on screen yet (the command
// opens its page first), so the request waits briefly until the part mounts.

const WAIT_MS = 15000
let pending = null
const listeners = new Set()

export function requestAction(name) {
  pending = { name, at: Date.now() }
  for (const listener of [...listeners]) listener()
}

export function useVoiceAction(name, handler, enabled = true) {
  const latest = useRef(handler)
  latest.current = handler
  useEffect(() => {
    if (!enabled) return
    const check = () => {
      if (pending?.name !== name) return
      const fresh = Date.now() - pending.at < WAIT_MS
      pending = null
      if (fresh) latest.current()
    }
    check()
    listeners.add(check)
    return () => listeners.delete(check)
  }, [name, enabled])
}

// One speech language for the whole app, remembered on this device.
const LANGUAGE_KEY = 'dema-voice-language'
const LANGUAGES = ['ca-ES', 'es-ES', 'en-GB', 'zh-CN']
const languageListeners = new Set()

function readLanguage() {
  try {
    const stored = localStorage.getItem(LANGUAGE_KEY)
    return LANGUAGES.includes(stored) ? stored : 'ca-ES'
  } catch {
    return 'ca-ES'
  }
}

export function setVoiceLanguage(value) {
  if (!LANGUAGES.includes(value)) return
  try { localStorage.setItem(LANGUAGE_KEY, value) } catch {}
  for (const listener of [...languageListeners]) listener()
}

export function useVoiceLanguage() {
  return useSyncExternalStore(notify => {
    languageListeners.add(notify)
    return () => languageListeners.delete(notify)
  }, readLanguage)
}
