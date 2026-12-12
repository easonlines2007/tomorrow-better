// Reads a spoken check-in (Catalan, Spanish, English or Chinese) on the
// device, with no paid service. It only recognises common phrasings; anything
// else is left blank for the patient, because a missed answer is safer than a
// wrong one.

// Text is compared without accents or case, so "esgotàda" and "Esgotada" match.
export function normalize(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’`´]/g, "'").toLowerCase()
}

export const CJK = /[㐀-鿿]/

// Each rule is [label, pattern]. Within a field the first rule that matches
// wins, so more specific phrasings come first. Patterns that contain their
// own negation ("no he sortit", "not tired", "没睡好") are not cancelled by it
// (see match()). Languages are kept apart because their words do not overlap.
const CATALAN_SPANISH = {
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
    ['low', /no (tinc|tengo|sento|siento) (gaire |mucho |massa |molt )?(d')?estres|no (estic|estoy|em sento|me siento) (gens |nada )?(estressad|estresad|nervios|angoixad|agobiad)|sense estres|sin estres|tranquil|relaxad|relajad|calmad/],
    ['moderate', /una mica (d'estres|estressad|nervios)|un poc (estressad|nervios)|algo (estresad|nervios)|un poco (de estres|estresad|nervios)/],
    ['high', /estres|estressad|estresad|angoixa|angoixad|ansiet|ansios|ansiedad|agobiad|nervios/],
  ],
  activity: [
    ['low', /no he sortit|no he salido|no m'he mogut|no me he movido|no he fet res|no he hecho nada|(al|en el) (llit|sofa)|en la cama|tot el dia a casa|todo el dia en casa|poca activitat|poca actividad/],
    ['high', /(fet|hecho) (esport|exercici|deporte|ejercicio)|gimnas|he corregut|he corrido|he caminat molt|he caminado mucho|piscina|bicicleta|\bbici\b|molt activ|muy activ/],
    ['moderate', /he caminat|he caminado|passejad|passeig|paseado|paseo|(fet|hecho) la compra|feines de casa|tareas de casa|una mica d'activitat|algo de actividad/],
  ],
  symptoms: [
    ['none', /cap simptoma|sense simptomes|no tinc (cap )?(simptoma|molestia)|ningun sintoma|sin sintomas|no tengo (ningun )?(sintoma|molestia)/],
    ['pain', /dolor|em fa mal|me duele|mal de (cap|esquena|cames|cabeza|espalda)/],
    ['tingling', /formigue|formigues|hormigue|adormid|entumecid|pessigolle/],
    ['stiffness', /rigid|encarcarad|espasme|espasmo|tensio muscular|tension muscular/],
    ['other', /mareig|marejad|maread|vertig|borros|nausea|equilibri|equilibrio|tremol|temblor|visio doble|vision doble/],
  ],
}

const ENGLISH = {
  fatigue: [
    ['1', /not (very|that|too|so) tired|(don't|do not|didn't) feel (very|that|too|so) tired/],
    ['0', /not (at all )?tired|(don't|do not) feel tired|full of energy|lots of energy|plenty of energy|energetic/],
    ['4', /exhausted|worn out|wiped out|drained|(can't|cannot|can not) (even )?(get up|move)|no energy|extremely tired|completely tired/],
    ['3', /very tired|really tired|so tired|quite tired|pretty tired|very fatigued|a lot of fatigue/],
    ['1', /a (little|bit) tired|slightly tired|a little fatigued/],
    ['2', /tired|fatigue|fatigued|weary/],
  ],
  sleep: [
    ['regular', /(didn't|did not) sleep (too |that )?badly/],
    ['bad', /(didn't|did not|couldn't|could not|can't|cannot) sleep|slept (very )?(badly|poorly|terribly|little)|barely slept|hardly slept|insomnia|bad night|terrible night|woke up (a lot|many times|several times)/],
    ['regular', /slept (ok|okay|so so|so-so|alright|all right|more or less)|average night/],
    ['good', /slept (very |really )?(well|great|fine|good)|good night'?s? sleep|well rested|rested well/],
  ],
  stress: [
    ['low', /(don't|do not|didn't|did not) (feel|have) (much|a lot of|any|too much) stress|not (at all |very |that |too |so )?(stressed|anxious|nervous|worried)|no stress|calm|relaxed|peaceful/],
    ['moderate', /a (little|bit) (stressed|anxious|nervous|worried)|slightly (stressed|anxious|nervous|worried)|some stress/],
    ['high', /stress|anxious|anxiety|nervous|overwhelmed|worried/],
  ],
  activity: [
    ['low', /(didn't|did not|haven't|have not) (go out|leave the house|move|do anything)|stayed (in|home|at home|in bed)|in bed all day|on the (sofa|couch)|rested all day|not much activity/],
    ['high', /gym|went (running|for a run|swimming|cycling|hiking)|did (sport|exercise)|worked out|exercised|long walk|very active/],
    ['moderate', /(went for|took|had) a walk|walked|went shopping|did (the )?(shopping|housework|chores)|some activity/],
  ],
  symptoms: [
    ['none', /no symptoms|(don't|do not) have any symptoms|nothing hurts|feel fine/],
    ['pain', /pain|hurts|ache|aching|sore/],
    ['tingling', /tingl|pins and needles|numb/],
    ['stiffness', /stiff|spasm|cramp|rigid/],
    ['other', /dizz|blurr|vertigo|nause|balance|tremor|shaking|double vision/],
  ],
}

const CHINESE = {
  fatigue: [
    ['1', /(不|没有?)(是|感觉到?|觉得|感到)?(太|很|怎么|那么|特别)累/],
    ['0', /(不|没有?)(感觉到?|觉得|感到)?累|一点(也|都)不累|精力充沛|很有精神|精神(很好|不错)/],
    ['4', /累死|累坏|累瘫|累得不行|筋疲力尽|精疲力尽|起不来|动不了|没有?力气|没劲|非常非常累|特别特别累/],
    ['3', /很累|非常累|特别累|好累|太累|挺累|蛮累|十分累|累得很|很疲劳|非常疲劳|很疲惫|非常疲惫/],
    ['1', /有点累|有一点累|有些累|有点疲劳|有点疲惫/],
    ['2', /累|疲劳|疲惫|疲倦|乏力/],
  ],
  sleep: [
    ['regular', /睡得(还)?(一般|还行|还可以|凑合)|睡眠一般/],
    ['bad', /没有?睡(得)?(很|太|特别)?好|没怎么睡|睡不着|失眠|睡得(很|非常|特别)?(差|不好|很少|不踏实)|一夜没睡|醒了(好)?(几|很多)次|老是醒/],
    ['good', /睡得(很|非常|特别|挺)?(好|香|不错|踏实)|一觉到天亮|睡了个好觉|休息得很好/],
  ],
  stress: [
    ['low', /(没有?|不)(感觉到?|觉得|感到)?有?(很大的?|太大的?|什么|多大的?|那么大的?|很多)?压力|压力(没|不)(那么|太|很|是很|算)?大|不(是)?(很|太)?(紧张|焦虑|着急|担心)|放松|平静|轻松/],
    ['moderate', /有点(压力|紧张|焦虑|烦|担心)|压力有点/],
    ['high', /压力(很|非常|特别|好)?大|焦虑|紧张|烦躁|崩溃|担心|压力/],
  ],
  activity: [
    ['low', /没(有)?出门|没(怎么)?动|躺了一天|一直(在)?(躺|床上|沙发)|在家(待|呆)了一天|什么都没做|整天在家|没运动/],
    ['high', /运动|健身|跑步|游泳|骑(自行)?车|锻炼|走了很(多|久|远)|爬山|打球/],
    ['moderate', /散步|走了走|走路|出门|买菜|购物|逛|做家务|做饭|遛狗/],
  ],
  symptoms: [
    ['none', /没(有)?(任何)?(症状|不舒服)|没什么不舒服|一切(都)?正常/],
    ['pain', /疼|痛/],
    ['tingling', /发麻|麻木|[手脚腿]麻|针扎|刺痛/],
    ['stiffness', /僵硬|抽筋|痉挛|发紧/],
    ['other', /头晕|眩晕|晕|看不清|视力模糊|重影|恶心|站不稳|平衡|发抖|颤抖/],
  ],
}

const LANGUAGES = [CATALAN_SPANISH, ENGLISH, CHINESE]
const rulesFor = field => LANGUAGES.flatMap(language => language[field])
const SCALE_FIELDS = ['fatigue', 'sleep', 'stress', 'activity']

const NEGATION = /\b(no|ni|tampoc|tampoco|sense|sin|gens|nada|mai|nunca|not|never|without|nothing)\b|n't\b/
// A Chinese negation reaches the keyword through a feeling verb and a degree
// word: "没有感觉到很大的压力", "不觉得很累", "头不疼". It does not reach past
// other words, so in "今天没出门很累" the 没 belongs to 出门.
const CJK_NEGATION = /(不|没有?|无|别)(是|感觉到?|觉得|感到|认为)?有?(很|太|特别|非常|那么|怎么|有多|很大的?|太大的?|多大的?|那么大的?|什么)?$/
const OWN_NEGATION = /^(no|not|sense|sin|never|didn't|did not|couldn't|could not|can't|cannot|can not|haven't|have not|don't|do not) |gens |nada |cap simptoma|ningun |^[不没无]/

// Splitting at punctuation and "i / y / and / but / 但是" keeps a negation from
// leaking into the next part ("estic cansada però no tinc dolor"). The Catalan
// "i" is matched in lower case only, so the English "I" does not split.
export function clauses(text) {
  return String(text ?? '')
    .split(/[.,;:!?\n，。；：！？、]+|\s(?:i|y|[Pp]er[oò]|[Pp]erqu[eè]|[Pp]orque|and|but|because)\s|但是|不过|可是|而且|然后/)
    .map(part => part?.trim()).filter(Boolean)
}

function quote(clause) {
  if (CJK.test(clause)) return clause.length > 30 ? clause.slice(0, 30) + '…' : clause
  const words = clause.split(/\s+/)
  return words.length > 8 ? words.slice(0, 8).join(' ') + '…' : clause
}

function match(clause, pattern) {
  const normal = normalize(clause)
  const found = pattern.exec(normal)
  if (!found) return false
  if (OWN_NEGATION.test(found[0])) return true
  const before = normal.slice(0, found.index)
  // Chinese has no spaces, so only a negation right before the word counts:
  // "头不疼" and "我不觉得累" are negated, "今天没出门很累" is not.
  const negated = CJK.test(found[0]) ? CJK_NEGATION.test(before) : NEGATION.test(before)
  return !negated
}

export function readCheckInText(text) {
  const parts = clauses(text)
  const reading = { symptoms: null, fatigue: null, sleep: null, stress: null, activity: null, evidence: [] }

  for (const field of SCALE_FIELDS) {
    outer: for (const [label, pattern] of rulesFor(field)) {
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
  for (const [value, pattern] of rulesFor('symptoms')) {
    if (symptoms.includes(value)) continue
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
