import { CJK, normalize, readCheckInText } from './localReader.js'

// The assistant can ask the check-in one question at a time, out loud, and
// fill each answer from a short reply: a number or a word. The scales are the
// form's own (fatigue 0-4, the others three levels), so nothing is rounded.

export const INTERVIEW_FIELDS = ['symptoms', 'fatigue', 'sleep', 'stress', 'activity']

export const QUESTIONS = {
  ca: {
    symptoms: 'Quins símptomes tens avui? Per exemple fatiga, dolor, formigueig, rigidesa o altres. Si no en tens, digues cap.',
    fatigue: 'Com de cansada et sents avui? Digues un número del 0 al 4: 0 és gens i 4 és molta.',
    sleep: 'Com has dormit aquesta nit? Malament, regular o bé? També pots dir 1, 2 o 3.',
    stress: 'Quant d’estrès tens avui? Baix, moderat o alt? També pots dir 1, 2 o 3.',
    activity: 'Quanta activitat has fet avui? Baixa, moderada o alta? També pots dir 1, 2 o 3.',
    retry: 'No t’he entès. Torna-ho a dir, si us plau.',
    done: 'Ja està. Revisa les respostes i desa el registre.',
  },
  es: {
    symptoms: '¿Qué síntomas tienes hoy? Por ejemplo fatiga, dolor, hormigueo, rigidez u otros. Si no tienes, di ninguno.',
    fatigue: '¿Cómo de cansada te sientes hoy? Di un número del 0 al 4: 0 es nada y 4 es mucho.',
    sleep: '¿Cómo has dormido esta noche? ¿Mal, regular o bien? También puedes decir 1, 2 o 3.',
    stress: '¿Cuánto estrés tienes hoy? ¿Bajo, moderado o alto? También puedes decir 1, 2 o 3.',
    activity: '¿Cuánta actividad has hecho hoy? ¿Baja, moderada o alta? También puedes decir 1, 2 o 3.',
    retry: 'No te he entendido. ¿Puedes repetirlo?',
    done: 'Listo. Revisa las respuestas y guarda el registro.',
  },
  en: {
    symptoms: 'Which symptoms do you have today? For example fatigue, pain, tingling, stiffness or other. If you have none, say none.',
    fatigue: 'How tired do you feel today? Say a number from 0 to 4: 0 is not at all and 4 is very.',
    sleep: 'How did you sleep last night? Badly, so so, or well? You can also say 1, 2 or 3.',
    stress: 'How stressed are you today? Low, moderate or high? You can also say 1, 2 or 3.',
    activity: 'How active have you been today? Low, moderate or high? You can also say 1, 2 or 3.',
    retry: 'Sorry, I didn’t catch that. Please say it again.',
    done: 'All done. Check the answers and save the check-in.',
  },
  zh: {
    symptoms: '今天有哪些症状？比如疲劳、疼痛、发麻、僵硬，或者其他。没有的话请说没有。',
    fatigue: '今天有多累？请说0到4的一个数字，0是一点也不累，4是非常累。',
    sleep: '昨晚睡得怎么样？差、一般还是好？也可以说1、2、3。',
    stress: '今天压力大吗？低、中还是高？也可以说1、2、3。',
    activity: '今天活动多吗？少、中等还是多？也可以说1、2、3。',
    retry: '没听清，请再说一遍。',
    done: '好了，请检查答案并保存。',
  },
}

export const questionsFor = language => QUESTIONS[String(language).slice(0, 2)] ?? QUESTIONS.ca

const SKIP = /\b(passa|salta|seguent|siguiente|skip|next|no ho se|no lo se|i don't know|dont know)\b|跳过|下一个|不知道/
const NONE = /^(cap|cap simptoma|cap de|ningun[oa]?|none|no|nothing|no symptoms|没有|没|都没有|没有症状)$|no tinc cap|no tengo ningun|i don't have any|都没有|没有任何/
const OTHER = /\b(altres|altre|otros?|otras?|other|others)\b|其他|别的/

// Words for each level, checked from the lowest; "不高" / "not high" is low.
const LEVEL_WORDS = {
  sleep: [
    /dolent|\bmala?\b|malament|fatal|\bbad|badly|poor|terribl|差|不好|很糟|没睡/,
    /regular|normal|aixi aixi|asi asi|so so|so-so|\bok\b|okay|average|一般|还行|凑合|还可以/,
    /\bbona?\b|\bbuena?\b|\bbe\b|\bbien\b|good|well|great|好|不错|香/,
  ],
  stress: [
    /\bbaix|\bbaj[oa]\b|\blow\b|\bpoc\b|\bpoco\b|little|not (high|much|a lot)|不(高|大|多)|低|小|没|轻松/,
    /moderad|moderat|mitj|medi[oa]?\b|medium|moderate|\bsome\b|中|一般/,
    /\balt[ao]?\b|\bhigh\b|\bmolt\b|\bmucho\b|a lot|lots|高|大|很多/,
  ],
}
LEVEL_WORDS.activity = [
  [LEVEL_WORDS.stress[0].source, '|少|没动|没出门'].join(''),
  [LEVEL_WORDS.stress[1].source, '|中等'].join(''),
  [LEVEL_WORDS.stress[2].source, '|多'].join(''),
].map(source => new RegExp(source))

const NUMBER_WORDS = [
  [0, /\b(zero|cero)\b|零/],
  [1, /\b(u|un|una|uno|one)\b|一/],
  [2, /\b(dos|two)\b|二|两/],
  [3, /\b(tres|three)\b|三/],
  [4, /\b(quatre|cuatro|four)\b|四/],
  [5, /\b(cinc|cinco|five)\b|五/],
]

export function numberIn(text) {
  const digit = /\d+/.exec(text)
  if (digit) return Number(digit[0])
  const found = NUMBER_WORDS.map(([value, pattern]) => ({ value, at: pattern.exec(text)?.index ?? -1 }))
    .filter(item => item.at >= 0).sort((a, b) => a.at - b.at)
  return found.length ? found[0].value : null
}

// What a short reply means for one question: { value }, { skip: true }, or
// null when it was not understood (the assistant then asks again).
export function parseAnswer(field, reply) {
  const text = normalize(reply).replace(/[.,;:!?。，！？、]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!text) return null
  if (SKIP.test(text)) return { skip: true }

  if (field === 'symptoms') {
    if (NONE.test(text)) return { value: [] }
    const heard = (readCheckInText(text).symptoms ?? []).filter(value => value !== 'none')
    if (OTHER.test(text) && !heard.includes('other')) heard.push('other')
    return heard.length ? { value: heard } : null
  }

  if (field === 'fatigue') {
    // A digit wins; then phrases ("一点也不累" is 0, not the 一 in it); then
    // number words ("tres", "三").
    const digit = /\d+/.exec(text)
    const label = readCheckInText(text).fatigue
    const number = digit ? Number(digit[0]) : label !== null ? Number(label) : numberIn(text)
    return number !== null && number <= 4 ? { value: number } : null
  }

  const words = LEVEL_WORDS[field]
  const level = words.findIndex(pattern => pattern.test(text))
  if (level >= 0) return { value: level }
  const number = numberIn(text)
  if (number !== null) return number >= 1 && number <= 3 ? { value: number - 1 } : null
  const label = readCheckInText(text)[field]
  const index = { sleep: ['bad', 'regular', 'good'], stress: ['low', 'moderate', 'high'], activity: ['low', 'moderate', 'high'] }[field].indexOf(label)
  return index >= 0 ? { value: index } : null
}

// A form suggestion for one answered question, quoting the reply.
export function answerSuggestion(field, value, reply) {
  const quote = CJK.test(reply) ? reply.slice(0, 30) : reply.slice(0, 80)
  return { answers: { [field]: value }, evidence: { [field]: quote.trim() } }
}
