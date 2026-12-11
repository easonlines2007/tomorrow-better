import { generateDemoDiary } from './scenarios.js'

export function initializeDemoDiary(profile, transaction) {
  if (!profile.demo || profile.demo.diaryInitialized) return
  const days = transaction.objectStore('diaryDays')
  for (const day of generateDemoDiary(profile.demo.scenarioId)) {
    days.add({ personId: profile.personId, ...day })
  }
  profile.demo.diaryInitialized = true
}
