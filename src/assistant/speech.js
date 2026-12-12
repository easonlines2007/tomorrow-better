// Turns the browser's speech results into one text. Android Chrome sometimes
// repeats what it already heard in each new result, and sometimes stops
// without marking anything final, so both cases are handled here.

function join(text, piece) {
  if (!text) return piece
  const lowerText = text.toLowerCase()
  const lowerPiece = piece.toLowerCase()
  if (lowerPiece.startsWith(lowerText)) return piece
  if (lowerText.endsWith(lowerPiece)) return text
  return text + ' ' + piece
}

// Reads a question aloud with the browser's own free voice. Resolves when it
// has finished (or at once without speech synthesis, or after a safety delay
// in case the browser never reports the end).
export function speak(text, language) {
  const synth = globalThis.speechSynthesis
  if (!synth || !globalThis.SpeechSynthesisUtterance) return Promise.resolve()
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = language
    utterance.rate = 0.95
    const prefix = language.slice(0, 2).toLowerCase()
    const voice = synth.getVoices().find(item => item.localService && item.lang?.toLowerCase().replace('_', '-').startsWith(prefix))
    if (!voice) return resolve()
    utterance.voice = voice
    let timer
    const done = () => { clearTimeout(timer); resolve() }
    timer = setTimeout(done, 5000 + text.length * 150)
    utterance.onend = done
    utterance.onerror = done
    synth.speak(utterance)
  })
}

// Listens for one short reply and decides itself when the reply is over,
// because Android Chrome can keep listening long after the patient stops:
// - a reply that `isComplete` accepts ends after `settleMs` without new words
//   (at once when the browser marks it final);
// - any other words end after `silenceMs` without new words;
// - nothing at all ends after `maxMs`.
// `session.finish()` ends it now (the "He respost" button); `session.recognition`
// lets the caller abort it.
export function listenOnce(Recognition, language, session, onText = () => {}, {
  isComplete = () => false, settleMs = 700, silenceMs = 1500, maxMs = 10000, stopGraceMs = 1500,
} = {}) {
  return new Promise((resolve, reject) => {
    const listener = new Recognition()
    listener.lang = language
    listener.continuous = false
    listener.interimResults = true
    let heard = ''
    let settled = false
    let quiet = null
    let grace = null
    const deadline = setTimeout(() => finish(), maxMs)

    function end(error) {
      if (settled) return
      settled = true
      clearTimeout(quiet)
      clearTimeout(grace)
      clearTimeout(deadline)
      if (session.recognition === listener) session.recognition = null
      if (session.finish === finish) session.finish = null
      if (error) reject(error)
      else resolve(heard)
    }
    function finish() {
      if (settled) return
      clearTimeout(quiet)
      try { listener.stop() } catch {}
      if (settled) return
      // Some browsers never report the end after stop(): do not wait for ever.
      grace ??= setTimeout(() => { try { listener.abort() } catch {} end() }, stopGraceMs)
    }

    listener.onresult = event => {
      if (settled) return
      heard = assembleTranscript(event.results)
      onText(heard)
      clearTimeout(quiet)
      const final = Array.from(event.results).every(result => result.isFinal)
      if (isComplete(heard)) {
        if (final) finish()
        else quiet = setTimeout(finish, settleMs)
      } else if (heard) {
        quiet = setTimeout(finish, silenceMs)
      }
    }
    listener.onerror = event => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        end(new DOMException('The microphone is not allowed.', 'NotAllowedError'))
      } else if (event.error === 'no-speech' || session.stopped) {
        heard = ''
        end()
      } else end(new DOMException('Speech recognition failed.', 'AbortError'))
    }
    listener.onend = () => end()
    session.recognition = listener
    session.finish = finish
    try { listener.start() } catch (error) { end(error) }
  })
}

// `results` is a SpeechRecognitionResultList (or an array shaped like one).
export function assembleTranscript(results) {
  let heard = ''
  let pending = ''
  for (const result of Array.from(results ?? [])) {
    const piece = result?.[0]?.transcript?.trim()
    if (!piece) continue
    if (result.isFinal) heard = join(heard, piece)
    else pending = join(pending, piece)
  }
  // Text still being recognised counts too: it is what the patient sees.
  return pending ? join(heard, pending) : heard
}
