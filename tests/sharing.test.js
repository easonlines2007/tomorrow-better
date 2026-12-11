import assert from 'node:assert/strict'
import test from 'node:test'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { loadDemo } from '../src/demo/demoStore.js'
import { DEMO_DAY } from '../src/demo/scenarios.js'
import { readClinicReport } from '../src/sharing/clinicStore.js'
import { readResearchCsv } from '../src/sharing/researchStore.js'
import { clearProfile, createProfile, setConsent } from '../src/profiles/profileStore.js'
import { getPlan, savePlan } from '../src/plans/planStore.js'
import { shiftDay } from '../src/calendar.js'
import { readLedger, saveLedgerEntry } from '../src/ledger/ledgerStore.js'

test('download regenerates the whitelisted CSV under current consent, independently of clinic', async () => {
  globalThis.indexedDB = new IDBFactory()
  globalThis.IDBKeyRange = IDBKeyRange
  const { activePersonId: id } = await loadDemo('laia')
  await setConsent(id, 'diary', true)
  await assert.rejects(readResearchCsv(id), { name: 'NotAllowedError' })
  await setConsent(id, 'research', true)
  const preview = await readResearchCsv(id)
  assert.equal(preview.count, 83)
  assert.equal(preview.csv.split('\r\n')[0],
    'date,symptom_count,fatigue_score_0_4,sleep_score_0_2,stress_score_0_2,activity_score_0_2')
  assert.match(preview.csv, /,,/)
  assert.ok(!preview.csv.includes(id))
  await setConsent(id, 'research', false)
  await assert.rejects(readResearchCsv(id), { name: 'NotAllowedError' })
  const report = await readClinicReport(id, DEMO_DAY, 30, { diary: true })
  assert.ok(report.history.savedCount)
  assert.equal(report.finance, null)
})

test('profile deletion removes its plan and ledger and keeps separate consent and data intact', async () => {
  globalThis.indexedDB = new IDBFactory()
  const { activePersonId: other } = await createProfile()
  await setConsent(other, 'ledger', true)
  await saveLedgerEntry(other, 'care', { day: '2026-11-22', careMinutes: 240 })
  const { activePersonId: id } = await loadDemo('laia')
  await setConsent(id, 'ledger', true)
  await saveLedgerEntry(id, 'expenses', { day: '2026-11-03', category: 'therapy', amountCents: 8000 })
  const plan = await savePlan(id, shiftDay(DEMO_DAY, 1), { kind: 'rest', time: 'afternoon' })
  assert.deepEqual(await getPlan(id), plan)
  const result = await clearProfile(id)
  assert.equal(result.activePersonId, other)
  assert.equal((await readLedger(other)).care[0].careMinutes, 240)
  const { activePersonId: replacement } = await loadDemo('laia')
  assert.notEqual(replacement, id)
  await setConsent(replacement, 'ledger', true)
  assert.equal((await readLedger(replacement)).expenses.length, 0)
  assert.equal(await getPlan(replacement), null)
})
