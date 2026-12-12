import { presentationDiary } from './presentation.js'
import { writeProtected } from '../storageCrypto.js'
import { generateDemoDiary } from './scenarios.js'

export async function initializeDemoDiary(profile, transaction) {
  if (!profile.demo || profile.demo.diaryInitialized) return
  const days = transaction.objectStore('diaryDays')
  const rows = profile.demo.presentation ? presentationDiary(profile) : generateDemoDiary(profile.demo.scenarioId).map(day => ({ personId: profile.personId, ...day }))
  await writeProtected(days, rows, 'add')
  profile.demo.diaryInitialized = true
}
