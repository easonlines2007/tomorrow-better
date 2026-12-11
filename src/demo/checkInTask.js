import { SCALES } from '../diary/answers.js'

// The task card and the first-receipt check use the same synthetic answers.
export const taskLevels = Object.freeze({ fatigue: 3, sleep: 1, stress: 2, activity: 1 })

export function measureCheckIn(elapsedMs, answers) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw new RangeError('Invalid elapsed time.')
  const matches = Array.isArray(answers.symptoms) && answers.symptoms.length === 0 &&
    SCALES.every(({ key }) => answers[key] === taskLevels[key])
  return {
    // Truncate to milliseconds so a time below the limit never displays as 30 seconds.
    elapsedMs: Math.floor(elapsedMs),
    matches,
    passed: matches && elapsedMs < 30_000,
  }
}
