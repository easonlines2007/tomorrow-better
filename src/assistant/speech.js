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
    const voice = synth.getVoices().find(item => item.lang?.toLowerCase().replace('_', '-').startsWith(prefix))
    if (voice) utterance.voice = voice
    let timer
    const done = () => { clearTimeout(timer); resolve() }
    timer = setTimeout(done, 5000 + text.length * 150)
    utterance.onend = done
    utterance.onerror = done
    synth.speak(utterance)
  })
}

// Listens for one short reply. `session.recognition` lets the caller stop it.
export function listenOnce(Recognition, language, session, onText = () => {}) {
  return new Promise((resolve, reject) => {
    const listener = new Recognition()
    listener.lang = language
    listener.continuous = false
    listener.interimResults = true
    let heard = ''
    listener.onresult = event => {
      heard = assembleTranscript(event.results)
      onText(heard)
    }
    listener.onerror = event => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        reject(new DOMException('The microphone is not allowed.', 'NotAllowedError'))
      }
    }
    listener.onend = () => {
      session.recognition = null
      resolve(heard)
    }
    session.recognition = listener
    listener.start()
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
