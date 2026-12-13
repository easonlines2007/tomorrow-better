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

// Tasks that use the microphone themselves (the spoken questions, a voice
// note) say while they run, so the continuous voice control waits for them
// instead of listening over them.
const busyTasks = new Set()

export function markTaskBusy(name, busy) {
  if (busy) busyTasks.add(name)
  else busyTasks.delete(name)
}

export function useTaskBusy(name, busy) {
  useEffect(() => {
    if (!busy) return
    markTaskBusy(name, true)
    return () => markTaskBusy(name, false)
  }, [name, busy])
}

// Waits for a requested task to start (up to `startMs`) and then to end.
export async function waitForTask(name, isStopped, { startMs = 15000, stepMs = 200 } = {}) {
  const pause = () => new Promise(resolve => setTimeout(resolve, stepMs))
  for (let waited = 0; !busyTasks.has(name) && waited < startMs; waited += stepMs) {
    if (isStopped()) return
    await pause()
  }
  while (busyTasks.has(name) && !isStopped()) await pause()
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
