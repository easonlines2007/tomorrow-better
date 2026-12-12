import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from './language.js'
import Signature from './Signature.jsx'
import './picker.css'

function usePicker(onSelect) {
  const anchor = useRef(null)
  const menu = useRef(null)
  const id = useId()
  const [list, setList] = useState(null)
  const [expanded, setExpanded] = useState(false)
  function close(focus = false) {
    setExpanded(false)
    if (focus) anchor.current?.focus({ preventScroll: true })
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) setList(null)
  }
  function show(items, selected) {
    if (expanded) return close(true)
    if (anchor.current.matches(':disabled')) return
    setList({ items, selected })
    setExpanded(true)
  }

  useLayoutEffect(() => {
    if (!expanded) return
    const box = menu.current
    const rect = anchor.current.getBoundingClientRect()
    const bottom = document.querySelector('.tabs')?.getBoundingClientRect().top ?? innerHeight
    const above = bottom - rect.bottom < Math.min(290, box.scrollHeight + 20) && rect.top > bottom - rect.bottom
    box.style.width = Math.min(innerWidth - 24, Math.max(rect.width, 214)) + 'px'
    box.style.left = Math.max(12, Math.min(rect.left, innerWidth - box.offsetWidth - 12)) + 'px'
    box.style.maxHeight = Math.min(340, (above ? rect.top : bottom - rect.bottom) - 18) + 'px'
    box.style.top = (above ? rect.top - box.offsetHeight - 6 : rect.bottom + 6) + 'px'
    box.style.transformOrigin = above ? 'bottom' : 'top'
    const current = box.querySelector('[aria-pressed=true]') ?? box.querySelector('button')
    current?.focus({ preventScroll: true })
    if (current) box.scrollTop = current.offsetTop - box.clientHeight / 2
    function outside(event) {
      if (!box.contains(event.target) && !anchor.current.parentElement.contains(event.target)) close()
    }
    function dismiss(event) {
      if (event.type === 'scroll') {
        if (event.target === box || Math.abs(anchor.current.getBoundingClientRect().top - rect.top) < 4) return
      }
      close()
    }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('hashchange', dismiss)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('hashchange', dismiss)
    }
  }, [expanded])

  function navigate(event) {
    const buttons = [...menu.current.querySelectorAll('button:enabled')]
    const i = buttons.indexOf(event.target)
    const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (event.key === 'Tab' || event.key === 'Escape') {
      if (event.key === 'Escape') event.preventDefault()
      close(true)
    } else if (next != null) {
      event.preventDefault()
      buttons[(next + buttons.length) % buttons.length]?.focus()
    }
  }
  const popup = list && createPortal(
    <div ref={menu} className="picker-popup" role="group" id={id} aria-label={t('Tria')}
      inert={!expanded} onKeyDown={navigate} onAnimationEnd={event => {
        if (!expanded && event.target === menu.current) setList(null)
      }}>
      {list.items.map((item, index) => <button key={index} type="button" disabled={item.disabled}
        aria-pressed={index === list.selected} lang={item.lang} onClick={() => {
          close(true)
          onSelect(index)
        }}>{item.text}</button>)}
    </div>, document.body)
  return { anchor, expanded, show, popup, id }
}

const languages = [{ lang: 'ca', text: 'Català' }, { lang: 'en', text: 'English' }, { lang: 'zh', text: '简体中文' }]
export function LanguageMenu({ lang, change }) {
  const { anchor, expanded, show, popup, id } = usePicker(index => change(languages[index].lang))
  return <div className="language-menu">
    <button className="brand" type="button" ref={anchor} aria-expanded={expanded} aria-controls={expanded ? id : undefined}
      aria-label={t('Idioma')} onClick={() => show(languages, languages.findIndex(item => item.lang === lang))}>
      <img src="/quadern.svg?v=book1" alt="" width="40" height="40" />
      <Signature />
      <span className="language-label">{lang === 'zh' ? '中文' : lang.toUpperCase()}</span>
    </button>
    {popup}
  </div>
}

// Keep the real select for labels, form submission, reset and keyboard input.
export default function Picker(props) {
  const { anchor, expanded, show, popup } = usePicker(index => {
    const select = anchor.current
    if (select.matches(':disabled') || select.selectedIndex === index) return
    select.selectedIndex = index
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  function open(event) {
    event.preventDefault()
    const select = anchor.current
    show(Array.from(select.options, option => ({ text: option.text, disabled: option.disabled })), select.selectedIndex)
  }
  return <span className="picker" data-open={expanded}>
    <select {...props} ref={anchor} onKeyDown={event => {
      if (['Enter', ' '].includes(event.key) || (event.altKey && event.key === 'ArrowDown')) open(event)
    }} />
    <span aria-hidden="true" className="picker-hit" onClick={open} />
    {popup}
  </span>
}
