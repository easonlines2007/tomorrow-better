import test from 'node:test'
import assert from 'node:assert/strict'
import english from '../src/en.json' with { type: 'json' }
import chinese from '../src/zh.json' with { type: 'json' }
import { localized, setLanguage, t } from '../src/language.js'

test('Chinese covers the English interface and existing formatters switch locale', () => {
  for (const key of Object.keys(english)) assert.ok(chinese[key]?.trim(), key)
  const date = localized(Intl.DateTimeFormat, { month: 'long', timeZone: 'UTC' })
  globalThis.document = { documentElement: {} }
  try {
    setLanguage('zh')
    assert.equal(t('Perfil A'), '档案 A')
    assert.equal(t('Permisos i dades'), '权限与数据')
    assert.equal(date.format(new Date('2026-03-01')), '三月')
    setLanguage('en')
    assert.equal(date.format(new Date('2026-03-01')), 'March')
  } finally {
    setLanguage('ca')
    delete globalThis.document
  }
})
