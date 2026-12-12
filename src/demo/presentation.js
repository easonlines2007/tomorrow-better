import { shiftDay } from '../calendar.js'
import { isConsentGranted } from '../consent/permissions.js'
import { EMPTY_ANSWERS, normalizeAnswers } from '../diary/answers.js'
import { personalForecast } from '../prediction/personal.js'
import { snapshotOf } from '../prediction/review.js'
import { writeProtected } from '../storageCrypto.js'
import { mockWearable } from '../wearable/wearableData.js'
import { DEMO_DAY, generateDemoDiary } from './scenarios.js'

// Keep Marc's earlier diary intact. The newest month is a separate synthetic
// six-input series, generated without converting the old scale into labels.
export function presentationDiary(profile) {
  const { personId } = profile
  const days = generateDemoDiary('marc').filter(row => row.localDay < shiftDay(DEMO_DAY, -30))
    .map(row => ({ personId, ...row }))
  let previousStress = 2
  for (let i = 0; i <= 30; i++) {
    const localDay = shiftDay(DEMO_DAY, i - 30)
    const savedAt = localDay + 'T17:30:00.000Z'
    const stress = [2, 4, 3, 5, 2, 1, 3][i % 7]
    const fatigue = 2 + previousStress + i % 2
    const six = i === 30 ? { fatigue: 6, stress: 4, ...mockWearable(profile) } : {
      fatigue, stress, pulse: 62 + i % 12, sleep: 6 + (i % 5) * 0.5,
      steps: 4200 + (i * 736) % 7000, skin: (i % 7 - 3) / 10,
    }
    const symptoms = six.fatigue >= 6 ? ['fatigue'] : []
    if (i % 3 === 0) symptoms.push('pain')
    if (i % 4 === 1) symptoms.push('stiffness')
    const answers = normalizeAnswers({ ...EMPTY_ANSWERS, symptoms, six })
    const revision = { revision: 1, availableAt: savedAt, savedAt, answers }
    days.push({ personId, localDay, revisions: [revision] })
    // Historical predictions precede weather activation and only use data up to that day.
    if (i < 30) revision.forecast = snapshotOf(personalForecast(personId, localDay, days, null), null, savedAt)
    previousStress = stress
  }
  return days
}

export async function seedPresentationLedger(profile, transaction) {
  if (!isConsentGranted(profile, 'ledger')) return
  const data = {
    expenses: [
      { id: 'therapy', category: 'therapy', day: '2026-11-03', amountCents: 8000 },
      { id: 'trip', category: 'transport', day: '2026-11-22', amountCents: 2000 },
    ],
    care: [{ id: 'care', day: '2026-11-22', careMinutes: 240 }],
    applications: [{ id: 'aid', kind: 'cash', day: '2026-11-02', outcome: 'approved', decisionDay: '2026-11-20' }],
    payments: [{ id: 'payment', applicationId: 'aid', day: '2026-11-25', amountCents: 6000 }],
    links: ['therapy', 'trip'].map(expenseId => ({ expenseId, applicationId: 'aid' })),
    matches: [{ id: 'match', paymentId: 'payment', expenseId: 'therapy', amountCents: 6000 }],
  }
  await writeProtected(transaction.objectStore('profileData'), [{ personId: profile.personId, area: 'ledger', data }], 'add')
}
