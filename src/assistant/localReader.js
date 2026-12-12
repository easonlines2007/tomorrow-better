// Reads a spoken check-in (Catalan or Spanish) on the device, with no paid
// service. It only recognises common phrasings; anything else is left blank
// for the patient, because a missed answer is safer than a wrong one.

// Text is compared without accents or case, so "esgotàda" and "Esgotada" match.
export function normalize(text) {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`´]/g, "'").toLowerCase()
}

// Each rule is [label, pattern]. Within a field the first rule that matches
// wins, so more specific phrasings come first. Patterns that contain their
// own negation ("no he sortit") are not cancelled by it (see match()).
const RULES = {
  fatigue: [
    ['1', /no (estic|estoy) (gaire|massa|muy|tan) cansad/],
    ['0', /no (estic|estoy|em sento|me siento) cansad|gens cansad|nada cansad|(ple|plena) d'energia|llen[oa] de energia|amb (molta )?energia|con (mucha )?energia/],
    ['4', /esgotad|rebentad|destrossad|extenuad|agotad|reventad|no (em )?puc (ni )?(aixecar|moure)|no puedo (ni )?(levantarme|moverme)|sense forces|sin fuerzas|molt,? molt cansad|muy,? muy cansad/],
    ['3', /molt cansad|bastant cansad|molta fatiga|molt de cansament|muy cansad|bastante cansad|mucho cansancio|mucha fatiga/],
    ['1', /una mica cansad|un poc cansad|algo cansad|un poco cansad/],
    ['2', /cansad|cansament|fatiga|cansancio/],
  ],
  sleep: [
    ['regular', /no he dormit malament|no he dormido mal\b/],
    ['bad', /no he (pogut )?dormi|no he (podido )?dormi|dormit (fatal|malament|molt poc|poquissim|poc)|dormido (fatal|mal|muy poco|poquisimo|poco)|insomni|m'he despertat (molt|moltes)|me he despertado (mucho|muchas)|mala nit|mala noche/],
    ['regular', /dormit (regular|aixi aixi|mes o menys)|dormido (regular|asi asi|mas o menos)/],
    ['good', /dormit (molt )?(be|genial|de meravella|tota la nit)|dormido (muy )?(bien|genial|de maravilla|toda la noche)|he descansat|he descansado/],
  ],
  stress: [
    ['low', /no (estic|estoy|em sento|me siento) (gens |nada )?(estressad|estresad|nervios|angoixad|agobiad)|sense estres|sin estres|tranquil|relaxad|relajad|calmad/],
    ['moderate', /una mica (d'estres|estressad|nervios)|un poc (estressad|nervios)|algo (estresad|nervios)|un poco (de estres|estresad|nervios)/],
    ['high', /estres|estressad|estresad|angoixa|angoixad|ansiet|ansios|ansiedad|agobiad|nervios/],
  ],
  activity: [
    ['low', /no he sortit|no he salido|no m'he mogut|no me he movido|no he fet res|no he hecho nada|(al|en el) (llit|sofa)|en la cama|tot el dia a casa|todo el dia en casa|poca activitat|poca actividad/],
    ['high', /(fet|hecho) (esport|exercici|deporte|ejercicio)|gimnas|he corregut|he corrido|he caminat molt|he caminado mucho|piscina|bicicleta|\bbici\b|molt activ|muy activ/],
    ['moderate', /he caminat|he caminado|passejad|passeig|paseado|paseo|(fet|hecho) la compra|feines de casa|tareas de casa|una mica d'activitat|algo de actividad/],
  ],
}

const SYMPTOM_RULES = [
  ['none', /cap simptoma|sense simptomes|no tinc (cap )?(simptoma|molestia)|ningun sintoma|sin sintomas|no tengo (ningun )?(sintoma|molestia)/],
  ['pain', /dolor|em fa mal|me duele|mal de (cap|esquena|cames|cabeza|espalda)/],
  ['tingling', /formigue|formigues|hormigue|adormid|entumecid|pessigolle/],
  ['stiffness', /rigid|encarcarad|espasme|espasmo|tensio muscular|tension muscular/],
  ['other', /mareig|marejad|maread|vertig|borros|nausea|equilibri|equilibrio|tremol|temblor|visio doble|vision doble/],
]

const NEGATION = /\b(no|ni|tampoc|tampoco|sense|sin|gens|nada|mai|nunca)\b/

// Splitting at punctuation and "i / y / però / pero" keeps a negation from
// leaking into the next part ("estic cansada però no tinc dolor").
export function clauses(text) {
  return String(text ?? '').split(/[.,;:!?\n]+|\s(?:i|y|pero|però|perque|perquè|porque)\s/i)
    .map(part => part.trim()).filter(Boolean)
}

function quote(clause) {
  const words = clause.split(/\s+/)
  return words.length > 8 ? words.slice(0, 8).join(' ') + '…' : clause
}

function match(clause, pattern) {
  const normal = normalize(clause)
  const found = pattern.exec(normal)
  if (!found) return false
  const ownNegation = /^(no|sense|sin) |gens |nada |cap simptoma|ningun /.test(found[0])
  // "no tinc dolor": a negation before the keyword cancels it, unless the rule expects one.
  if (!ownNegation && NEGATION.test(normal.slice(0, found.index))) return false
  return true
}

export function readCheckInText(text) {
  const parts = clauses(String(text ?? ''))
  const reading = { symptoms: null, fatigue: null, sleep: null, stress: null, activity: null, evidence: [] }

  for (const [field, rules] of Object.entries(RULES)) {
    outer: for (const [label, pattern] of rules) {
      for (const clause of parts) {
        if (match(clause, pattern)) {
          reading[field] = label
          reading.evidence.push({ field, quote: quote(clause) })
          break outer
        }
      }
    }
  }

  const symptoms = []
  let symptomQuote = null
  for (const [value, pattern] of SYMPTOM_RULES) {
    const clause = parts.find(part => match(part, pattern))
    if (clause) {
      symptoms.push(value)
      symptomQuote ??= quote(clause)
    }
  }
  // Moderate or worse tiredness is also the "Fatiga" symptom on the form.
  if (reading.fatigue !== null && Number(reading.fatigue) >= 2 && !symptoms.includes('fatigue')) {
    symptoms.push('fatigue')
    symptomQuote ??= reading.evidence.find(item => item.field === 'fatigue').quote
  }
  if (symptoms.length) {
    reading.symptoms = symptoms.length > 1 ? symptoms.filter(item => item !== 'none') : symptoms
    reading.evidence.push({ field: 'symptoms', quote: symptomQuote })
  }
  return reading
}
