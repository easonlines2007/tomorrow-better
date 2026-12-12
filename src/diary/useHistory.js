import { useEffect, useState } from 'react'
import { madridCalendarDay, shiftDay } from '../calendar.js'
import { listDiaryDays } from './diaryStore.js'

export function useToday(profile) {
  const [day, setDay] = useState(() => madridCalendarDay(Date.now()))
  useEffect(() => {
    const update = () => setDay(madridCalendarDay(Date.now()))
    const timer = window.setInterval(update, 60_000)
    window.addEventListener('focus', update)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', update)
    }
  }, [])
  return profile?.demo ? madridCalendarDay(profile.demo.clock) : day
}

export function useHistory(profile, today) {
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let request = 0
    function read() {
      const sequence = ++request
      listDiaryDays(profile.personId, shiftDay(today, -30), today).then(records => {
        if (sequence === request) setResult({ profile, today, records })
      }).catch(() => {
        if (sequence === request) setResult({ profile, today, error: true })
      })
    }
    setResult(null)
    if (!profile) return
    read()
    const onVisible = () => { if (!document.hidden) read() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      request++
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [profile, today, attempt])
  const current = result?.profile === profile && result?.today === today ? result : null
  return { ...current, retry: () => setAttempt(n => n + 1) }
}
