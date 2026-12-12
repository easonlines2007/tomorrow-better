import { useLayoutEffect, useRef } from 'react'

const staticView = window.matchMedia('(prefers-reduced-motion: reduce), print')

export function focusPage(smooth = false) {
  window.scrollTo({ top: 0, left: 0, behavior: smooth && !staticView.matches ? 'smooth' : 'instant' })
  const title = document.querySelector('main h1')
  if (title) {
    title.tabIndex = -1
    title.focus({ preventScroll: true })
  }
}

// Only animate the incoming page. Keeping an outgoing copy alive could
// duplicate form controls or keep a recording running after navigation.
export function usePageMotion(route, tab, personId, trial) {
  const main = useRef(null)
  const previous = useRef(null)
  useLayoutEffect(() => {
    if (route === null) return
    const from = previous.current
    previous.current = { route, tab, personId }
    focusPage()
    if (trial || route === 'inici' || staticView.matches || !main.current.animate) return

    const sameBook = from && from.personId === personId && from.route !== 'inici'
    const direction = sameBook ? Math.sign(tab - from.tab) : 0
    const returning = sameBook && ['registre', 'permisos', 'visita', 'recerca'].includes(from.route)
    const offset = direction ? [direction * 14, 0] : [0, returning ? -8 : 10]
    const animation = main.current.animate([
      { opacity: 0.35, transform: 'translate(' + offset[0] + 'px, ' + offset[1] + 'px)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 230, easing: 'cubic-bezier(.2,.72,.24,1)' })

    const cancel = () => animation.cancel()
    staticView.addEventListener('change', cancel)
    return () => {
      staticView.removeEventListener('change', cancel)
      cancel()
    }
  }, [route, tab, personId, trial])
  return main
}

// Keep the summary in view while exposing the start of the form above the
// fixed tabs. Native details still owns activation, focus and open state.
export function revealPanel(event) {
  const trigger = event.target.closest('summary, button[aria-expanded]')
  if (!trigger || event.defaultPrevented) return
  const summary = trigger.matches('summary')
  const panel = summary ? trigger.parentElement : trigger.parentElement.parentElement
  requestAnimationFrame(() => {
    if (!trigger.isConnected || (summary ? !panel.open : trigger.getAttribute('aria-expanded') !== 'true')) return
    if (document.activeElement !== trigger && panel.contains(document.activeElement)) return
    const tabs = document.querySelector('.tabs')
    if (!tabs) return
    const bottom = tabs.getBoundingClientRect().top
    const rect = trigger.getBoundingClientRect()
    const content = panel.lastElementChild.getBoundingClientRect().bottom - rect.bottom
    const preview = Math.min(196, bottom * .42, Math.max(100, content + 16))
    const delta = Math.min(rect.top - 12, rect.bottom + preview - bottom)
    if (delta > 0) window.scrollBy({ top: delta, behavior: staticView.matches ? 'instant' : 'smooth' })
  })
}
