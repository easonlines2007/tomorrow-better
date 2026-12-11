import { useSyncExternalStore } from 'react'

function subscribe(notify) {
  window.addEventListener('hashchange', notify)
  return () => window.removeEventListener('hashchange', notify)
}

export function usePage() {
  return useSyncExternalStore(subscribe, () => window.location.hash.slice(1))
}
