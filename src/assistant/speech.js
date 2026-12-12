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
