import { useLayoutEffect, useRef, useState } from 'react'
import Signature from './Signature.jsx'
import './intro.css'

// Sweep back and forth at a slight angle, like shading with the side of a pencil.
const shading = Array.from({ length: 60 }, (_, i) =>
  (i % 2 ? 'L-4 ' : 'L164 ') + (i * 3.6 - (i % 2 ? 0 : 46))).join(' ')

function Drawing() {
  return <svg viewBox="0 0 160 160" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <defs>
      <filter id="pencil-grain" x="-4%" y="-4%" width="108%" height="108%">
        <feTurbulence type="fractalNoise" baseFrequency=".67" numOctaves="3" seed="12" result="noise" />
        <feDisplacementMap in="SourceGraphic" in2="noise" scale="4" xChannelSelector="R" yChannelSelector="G" result="rough" />
        <feColorMatrix in="noise" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.35 .75 0 0 -.19" />
        <feComposite in="rough" operator="in" />
      </filter>
      <mask id="pencil-fill">
        <path className="shading" pathLength="1" d={'M-4 0' + shading} stroke="white" strokeWidth="7.5" />
      </mask>
    </defs>
    <g filter="url(#pencil-grain)">
      <g className="pencil-lines" stroke="#1b4c37" strokeWidth="3.5">
        <path pathLength="1" d="M81 2L48 2Q3 1 2 48L2 112Q3 158 48 158L112 158Q159 158 158 112L158 48Q158 2 112 2L80 2" />
        <path pathLength="1" d="M76 130Q57 115 26 119V84Q55 79 76 94V130L84 130V94Q105 80 134 84V119Q106 115 84 130" />
        <path pathLength="1" stroke="#df8c16" d="M48 76C48 34 112 34 112 76Z" />
        <path pathLength="1" stroke="#df8c16" strokeWidth="6" d="M46 55L36 45M80 34L80 25M114 55L123 45" />
      </g>
      <image href="/quadern.svg?v=book1" width="160" height="160" mask="url(#pencil-fill)" />
    </g>
  </svg>
}

function shouldPlay() {
  if (location.hash && location.hash !== '#inici') return false
  const visit = performance.getEntriesByType('navigation')[0]?.type
  if (visit === 'back_forward' || matchMedia('(prefers-reduced-motion: reduce), print').matches) return false
  try { return visit === 'reload' || !sessionStorage.getItem('dema-intro') }
  catch { return true }
}

export default function Intro() {
  const [playing, setPlaying] = useState(shouldPlay)
  const panel = useRef(null)
  useLayoutEffect(() => {
    if (!playing) return
    const layer = panel.current
    const controller = new AbortController()
    const { signal } = controller
    const finish = () => setPlaying(false)
    for (const type of ['click', 'keydown', 'wheel', 'touchmove', 'resize', 'pagehide', 'hashchange']) {
      window.addEventListener(type, finish, { passive: true, signal })
    }
    const motion = matchMedia('(prefers-reduced-motion: reduce), print')
    motion.addEventListener('change', finish, { signal })
    try { sessionStorage.setItem('dema-intro', '1') } catch { /* Optional. */ }

    const fallback = setTimeout(finish, 2900)
    async function moveToHeader() {
      if (!layer.animate || window.scrollY) return
      // Only the book crossfades. Measure the settled header just before
      // moving so a profile or language label loading cannot shift the target.
      const logo = layer.querySelector('.intro-logo')
      const signature = layer.querySelector('.signature')
      await Promise.all(logo.querySelector('img').getAnimations().map(animation => animation.finished))
      if (signal.aborted) return

      function fly(part, target, delay) {
        const from = part.getBoundingClientRect()
        const to = document.querySelector(target).getBoundingClientRect()
        const dx = to.left - from.left + (to.width - from.width) / 2
        const dy = to.top - from.top + (to.height - from.height) / 2
        const transform = 'translate3d(' + dx + 'px,' + dy + 'px,0) scale(' + to.width / from.width + ')'
        // Bow the lettering out to the right as it passes the book.
        const frames = part === signature ? [
          { transform: 'none', translate: '0px' },
          { translate: 'min(7vw, 36px)', offset: .48 },
          { translate: 'min(9vw, 47px)', offset: .67, easing: 'cubic-bezier(.33,0,.67,.4)' },
          { transform, translate: '0px' },
        ] : [{ transform: 'none' }, { transform }]
        return part.animate(frames, {
          duration: 570 - delay, delay, easing: 'cubic-bezier(.32,.82,.24,1)', fill: 'forwards',
        }).finished
      }
      await Promise.all([
        fly(logo, '.brand img', 0),
        fly(signature, '.brand .signature', 65),
        layer.querySelector('.intro-paper').animate([{ opacity: 1 }, { opacity: 0 }],
          { delay: 110, duration: 460, easing: 'ease-in-out', fill: 'forwards' }).finished,
      ])
    }
    moveToHeader().then(finish, finish)
    return () => { controller.abort(); clearTimeout(fallback) }
  }, [playing])

  if (!playing) return null
  return <div ref={panel} aria-hidden="true" className="intro">
    <div className="intro-paper" />
    <div className="intro-logo">
      <Drawing />
      <img src="/quadern.svg?v=book1" alt="" />
    </div>
    <Signature />
  </div>
}
