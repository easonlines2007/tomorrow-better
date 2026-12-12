import english from './en.json' with { type: 'json' }

import chinese from './zh.json' with { type: 'json' }

const key = 'dema-language'
export let language = 'ca'
try {
  const saved = globalThis.localStorage?.getItem(key)
  if (saved === 'en' || saved === 'zh') language = saved
} catch { /* Storage is optional. */ }

export function setLanguage(next) {
  language = next
  document.documentElement.lang = next
  try { localStorage.setItem(key, next) } catch { /* Keep this session's selection. */ }
}

export function t(text) {
  if (language === 'ca' || typeof text !== 'string') return text
  const label = text.trim()
  const dictionary = language === 'zh' ? chinese : english
  if (Object.hasOwn(dictionary, label)) return text.replace(label, dictionary[label])
  return text.replace(/^Perfil ([A-Z]+)$/, language === 'zh' ? '档案 $1' : 'Profile $1')
}

export function localized(Formatter, options) {
  const ca = new Formatter('ca-ES', options)
  const en = new Formatter('en-GB', options)
  const zh = new Formatter('zh-CN', options)
  return { format: value => ({ ca, en, zh })[language].format(value) }
}
