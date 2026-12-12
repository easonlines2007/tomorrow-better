import { withLocalData } from '../profiles/localData.js'
import { addLessons, lessonsFromCheckIn } from './phrasebook.js'
import { fieldsHeardIn } from './suggestions.js'

// The phrasebook is health data: it lives with the profile, follows the
// assistant permission and is deleted with the profile or the permission.
export const loadPhrasebook = personId => withLocalData(personId, 'phrasebook', 'assistant')

export async function learnFromCheckIn(personId, session) {
  let learnt = 0
  await withLocalData(personId, 'phrasebook', 'assistant', book => {
    const lessons = lessonsFromCheckIn(session, fieldsHeardIn(book))
    learnt = lessons.length
    return addLessons(book, lessons)
  })
  return learnt
}

export const forgetPhrasebook = personId => withLocalData(personId, 'phrasebook', 'assistant', () => null)
