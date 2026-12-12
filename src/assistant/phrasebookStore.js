import { withLocalData } from '../profiles/localData.js'
import { currentBook, suggestFromText } from './current.js'
import { addLessons, lessonsFromCheckIn } from './phrasebook.js'
import { fieldsHeardIn } from './suggestions.js'

// The phrasebook is health data: it lives with the profile, follows the
// assistant permission and is deleted with the profile or the permission.
export const loadPhrasebook = personId => withLocalData(personId, 'phrasebook', 'assistant')

export async function learnFromCheckIn(personId, session) {
  let learnt = 0
  await withLocalData(personId, 'phrasebook', 'assistant', book => {
    if (session.native) book = currentBook(book)
    const heard = session.native ? text => Object.keys(suggestFromText(text, book).answers) : fieldsHeardIn(book)
    const lessons = lessonsFromCheckIn(session, heard).filter(item => !/\d/.test(item.phrase))
    learnt = lessons.length
    const updated = addLessons(book, lessons)
    return session.native && updated ? { ...updated, scale: 'six' } : updated
  })
  return learnt
}

export const forgetPhrasebook = personId => withLocalData(personId, 'phrasebook', 'assistant', () => null)
