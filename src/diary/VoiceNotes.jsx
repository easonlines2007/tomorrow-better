import { t, localized } from '../language.js'
import { useEffect, useRef, useState } from 'react'
import { deleteVoiceNote, listVoiceNotes, MAX_VOICE_NOTE_MS, saveVoiceNote } from './voiceNotes.js'
import { useTaskBusy, useVoiceAction } from '../voice/voiceActions.js'

const timeFormat = localized(Intl.DateTimeFormat, { timeZone: 'Europe/Madrid', timeStyle: 'short' })
const preferredTypes = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus']

function clock(ms) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function errorText(cause) {
  switch (cause?.name) {
    case 'NotAllowedError': return 'Cal permetre el micròfon al navegador per gravar la nota.'
    case 'NotFoundError': return 'No s’ha trobat cap micròfon en aquest dispositiu.'
    case 'DayChangedError': return 'Ha començat un altre dia. Carrega el registre d’avui per gravar.'
    case 'ConflictError': return 'La demostració s’ha reiniciat. Carrega el registre actual.'
    case 'RangeError': return 'La gravació és buida o massa llarga. Torna-ho a provar.'
    default: return 'No s’ha pogut desar la nota de veu. Torna-ho a provar.'
  }
}

function NotePlayer({ note, onDelete, disabled }) {
  const [url, setUrl] = useState(null)
  useEffect(() => {
    const objectUrl = URL.createObjectURL(note.audio)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [note.audio])
  const time = timeFormat.format(new Date(note.recordedAt))
  return (
    <li className="voice-note">
      <span><time dateTime={note.recordedAt}>{time}</time> · {clock(note.durationMs)}</span>
      {url && <audio controls preload="metadata" src={url} aria-label={t('Nota de veu') + ' · ' + time} />}
      <button type="button" className="omit-answer" disabled={disabled}
        aria-label={t('Esborra la nota de veu') + ' · ' + time} onClick={() => onDelete(note)}>{t('Esborra')}</button>
    </li>
  )
}

export default function VoiceNotes({ profile, day, onRecording, playback = false, onEmpty }) {
  const { personId, demo } = profile
  const supported = typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
  const [notes, setNotes] = useState([])
  const [phase, setPhase] = useState('idle')
  const [elapsedMs, setElapsedMs] = useState(0)
  const [message, setMessage] = useState('')
  const recording = useRef(null)
  useEffect(() => {
    onRecording?.(phase !== 'idle')
    return () => onRecording?.(false)
  }, [phase, onRecording])
  const mounted = useRef(false)

  function reload() {
    return listVoiceNotes(personId, day).then(list => {
      if (!mounted.current) return
      setNotes(list)
      if (!list.length) onEmpty?.()
    })
  }

  useEffect(() => {
    mounted.current = true
    reload().catch(cause => { if (mounted.current) setMessage(errorText(cause)) })
    return () => {
      mounted.current = false
      // Leaving the page discards an unfinished recording and frees the microphone.
      const current = recording.current
      recording.current = null
      if (current) {
        clearInterval(current.timer)
        current.recorder.onstop = null
        if (current.recorder.state !== 'inactive') current.recorder.stop()
        current.stream.getTracks().forEach(track => track.stop())
      }
    }
  }, [personId, day])

  async function finish(current) {
    const durationMs = Math.min(performance.now() - current.startedAt, MAX_VOICE_NOTE_MS)
    current.stream.getTracks().forEach(track => track.stop())
    clearInterval(current.timer)
    if (recording.current !== current) return
    recording.current = null
    setPhase('saving')
    try {
      const audio = new Blob(current.chunks, { type: current.recorder.mimeType || current.chunks[0]?.type || 'audio/webm' })
      await saveVoiceNote(personId, day, audio, durationMs, demo?.generation ?? 0)
      await reload()
      if (mounted.current) setMessage('Nota de veu desada en aquest dispositiu.')
    } catch (cause) {
      if (mounted.current) setMessage(errorText(cause))
    } finally {
      if (mounted.current) setPhase('idle')
    }
  }

  async function start() {
    if (phase !== 'idle') return
    setPhase('starting')
    setMessage('')
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      const mimeType = preferredTypes.find(type => MediaRecorder.isTypeSupported?.(type))
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      const current = { recorder, stream, chunks: [], startedAt: performance.now(), timer: null }
      recorder.ondataavailable = event => { if (event.data.size) current.chunks.push(event.data) }
      recorder.onstop = () => finish(current)
      current.timer = setInterval(() => {
        const elapsed = performance.now() - current.startedAt
        setElapsedMs(elapsed)
        if (elapsed >= MAX_VOICE_NOTE_MS && recorder.state === 'recording') recorder.stop()
      }, 250)
      recording.current = current
      setElapsedMs(0)
      recorder.start(1000)
      setPhase('recording')
    } catch (cause) {
      clearInterval(recording.current?.timer)
      recording.current = null
      stream?.getTracks().forEach(track => track.stop())
      if (mounted.current) {
        setMessage(errorText(cause))
        setPhase('idle')
      }
    }
  }

  function stop() {
    const recorder = recording.current?.recorder
    if (recorder?.state === 'recording') recorder.stop()
  }

  // "Record a note" said to the whole-app voice control, which waits while it records.
  useVoiceAction('voice-note', start, supported && !playback && phase === 'idle')
  useTaskBusy('voice-note', !playback && phase !== 'idle')

  async function remove(note) {
    if (!window.confirm(t('Vols esborrar aquesta nota de veu? No es pot recuperar.'))) return
    try {
      await deleteVoiceNote(personId, day, note.recordedAt)
      await reload()
      if (mounted.current) setMessage('Nota de veu esborrada.')
    } catch (cause) {
      if (mounted.current) setMessage(errorText(cause))
    }
  }

  return (
    <section className="voice-notes" aria-labelledby="voice-notes-title">
      <h2 id="voice-notes-title">{t('Nota de veu')}{playback && ' · ' + day}</h2>
      {!playback && <>
      <p>{t('Fins a 2 minuts. La nota es desa xifrada en aquest dispositiu quan atures la gravació.')}</p>
      {!supported
        ? <p>{t('Aquest navegador no permet gravar àudio.')}</p>
        : phase === 'recording'
          ? <button type="button" className="diary-action voice-record recording" onClick={stop}>
              {t('Atura i desa')} · <span aria-hidden="true">{clock(elapsedMs)} / {clock(MAX_VOICE_NOTE_MS)}</span>
            </button>
          : <button type="button" className="diary-action voice-record" aria-disabled={phase !== 'idle'} onClick={start}>
              {phase === 'saving' ? t('Desant la nota…') : phase === 'starting' ? t('Obrint el micròfon…') : t('Grava una nota de veu')}
            </button>}
      </>}
      <p role="status" className="voice-status">{phase === 'recording' ? t('Gravant…') : t(message)}</p>
      {notes.length > 0 && <>
        {!playback && <h3>{t('Notes d’avui')}</h3>}
        <ul className="voice-note-list">
          {notes.map(note => <NotePlayer key={note.recordedAt} note={note} onDelete={remove} disabled={phase !== 'idle'} />)}
        </ul>
      </>}
    </section>
  )
}
