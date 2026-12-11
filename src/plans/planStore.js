import { madridCalendarDay, profileInstant, shiftDay } from '../calendar.js'
import { withLocalData } from '../profiles/localData.js'

export const planKinds = { rest: 'Descans', activity: 'Activitat' }
export const planTimes = { morning: 'Matí', afternoon: 'Tarda', evening: 'Vespre' }

export function getPlan(personId) {
  return withLocalData(personId, 'plans')
}

export function savePlan(personId, day, plan) {
  return withLocalData(personId, 'plans', null, (saved, profile) => {
    if (day !== shiftDay(madridCalendarDay(profileInstant(profile)), 1)) {
      throw new DOMException('The planning date has changed.', 'InvalidStateError')
    }
    if (plan && (!Object.hasOwn(planKinds, plan.kind) || !Object.hasOwn(planTimes, plan.time))) {
      throw new TypeError('Invalid plan.')
    }
    return plan && { day, kind: plan.kind, time: plan.time }
  })
}
