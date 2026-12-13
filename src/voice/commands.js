import { normalize } from '../assistant/localReader.js'

// Voice control of the whole app: what a short spoken command means.
// Pure functions only. Commands open pages, read what is on screen and start
// tasks the patient then finishes by hand; nothing here changes consent,
// shares data or deletes anything.

// Pages the voice can open: hash route, and its name in each language.
export const PAGES = {
  home: { hash: '', names: { ca: 'la portada', es: 'la portada', en: 'the home page', zh: '首页' } },
  registre: { hash: 'registre', names: { ca: 'el registre d’avui', es: 'el registro de hoy', en: 'today’s check-in', zh: '今天的记录' } },
  historial: { hash: 'historial', names: { ca: 'l’historial', es: 'el historial', en: 'the history', zh: '历史记录' } },
  previsio: { hash: 'previsio', names: { ca: 'la previsió de fatiga', es: 'la previsión de fatiga', en: 'the fatigue forecast', zh: '疲劳预测' } },
  comptes: { hash: 'comptes', names: { ca: 'el llibre de comptes', es: 'el libro de cuentas', en: 'the expenses book', zh: '账本' } },
  visita: { hash: 'visita', names: { ca: 'el resum per a la visita', es: 'el resumen para la visita', en: 'the visit summary', zh: '就诊摘要' } },
  recerca: { hash: 'recerca', names: { ca: 'la recerca', es: 'la investigación', en: 'the research page', zh: '研究页面' } },
  permisos: { hash: 'permisos', names: { ca: 'els permisos', es: 'los permisos', en: 'the permissions', zh: '权限设置' } },
  mes: { hash: 'mes', names: { ca: 'el menú Més', es: 'el menú Más', en: 'the More menu', zh: '更多' } },
}

// Checked in order: actions before pages, and "start the check-in" before
// "open the check-in". Words are matched on the normalized text (no accents,
// lower case); Chinese needs no word boundaries.
const ACTIONS = [
  // Ends the continuous listening. "Stop" only silences the current reply.
  ['end', /\b(acaba|acabem|acabar|surt|sortir|finalitza|termina|finaliza|terminar|end|exit|quit|bye|goodbye|adeu|adios)\b|\b(stop listening|deixa d'escoltar|deja de escuchar|that's all|ja esta|ya esta)\b|结束|退出|再见|关闭语音|不用了/],
  ['stop', /^(atura(t|'t)?|para|prou|calla|basta|stop|quiet|silence|enough|停|停止|别说了|安静)$|\b(atura't|deixa de parlar|stop talking|be quiet)\b|别说了|不要说了/],
  ['help', /\b(ajuda|ajudam|ayuda|ayudame|help)\b|que (puc|puedo) (dir|decir)|what can (i|you) (say|do)|帮助|帮忙|能做什么|可以说什么|怎么用/],
  ['interview', /\b(comenca|comencem|fes-me|fesme|empieza|empecemos|hazme|start|begin|ask me)\b.*\b(registre|registro|preguntes|preguntas|check-?in|questions|entry)\b|\b(pregunta'?m|preguntame)\b|开始(今天的)?记录|开始填|问我|提问|开始问/],
  ['note', /\b(grava|gravar|enregistra|graba|grabar|record)\b.*\b(nota|note|audio|veu|voz|voice)\b|\bnota de (veu|voz)\b|\bvoice note\b|录音|语音笔记|录一段|录个|录一条/],
  ['week', /\b(setmana|semana|week)\b|这周|本周|这个星期|这星期|一周/],
  ['read-prediction', /\b(llegeix|llegir|lee|leer|read|digues|dime|tell me|what)\b.*\b(previsio|prediccio|prevision|prediccion|forecast|prediction)\b|(读|念|说说|告诉我).*预测|预测.*(怎么样|是什么|多少|如何)|明天.*(累|疲劳)/],
  ['read', /\b(llegeix|llegeix-me|llegir|lee|leeme|leer|read|read it|read this)\b|que (diu|pone|dice)|what does it say|读(一下|出来|给我)?|念(一下|出来|给我)?|朗读/],
  ['back', /^(enrere|endarrere|atras|back|go back|返回|后退|上一页)$|\b(torna enrere|ves enrere|vuelve atras|ve atras|go back|previous page)\b|返回|后退|上一页/],
  ['scroll-down', /\b(baixa|avall|abajo|baja|scroll down|down)\b|往下|向下|下滑|下一屏/],
  ['scroll-up', /\b(puja|amunt|arriba|sube|scroll up|up)\b|往上|向上|上滑|上一屏/],
]

const PAGE_WORDS = [
  ['historial', /\b(historial|history|historic)\b|历史/],
  ['previsio', /\b(previsio|prediccio|prevision|prediccion|forecast|prediction)\b|预测/],
  ['comptes', /\b(comptes|compte|despeses|cuentas|gastos|ledger|accounts|expenses)\b|账本|账目|花费|费用|开支|报销/],
  ['visita', /\b(visita|visit|resum|resumen|summary|metge|metgessa|medico|medica|doctor|clinic|consulta)\b|就诊|医生|看病|门诊|摘要/],
  ['recerca', /\b(recerca|investigacio|investigacion|research)\b|研究/],
  ['permisos', /\b(permisos|permis|permiso|permissions|permission|privacitat|privacidad|privacy)\b|权限|隐私/],
  ['registre', /\b(registre|registro|check-?in|diari|diario|diary|entry)\b|记录|日记|填写/],
  ['mes', /\b(mes|menu|more|mas|opcions|opciones|options|settings)\b|更多|菜单|设置/],
  ['home', /\b(inici|portada|inicio|home|main page|start page|quadern|cuaderno|avui|hoy|today)\b|首页|主页|开始页|今天/],
]

const clean = text => normalize(text).replace(/[.,;:!?¡¿。，！？、"«»]/g, ' ').replace(/\s+/g, ' ').trim()

// The command a short phrase asks for, or null: { action } or { action: 'go', page }.
export function matchCommand(text) {
  const phrase = clean(text)
  if (!phrase) return null
  for (const [action, pattern] of ACTIONS) if (pattern.test(phrase)) return { action }
  for (const [page, pattern] of PAGE_WORDS) if (pattern.test(phrase)) return { action: 'go', page }
  return null
}

export const language = code => (['ca', 'es', 'en', 'zh'].includes(String(code).slice(0, 2)) ? String(code).slice(0, 2) : 'ca')

const REPLIES = {
  ca: {
    go: name => `Obro ${name}.`, here: name => `Ja ets a ${name}.`, back: 'Torno enrere.',
    read: 'Et llegeixo la pàgina.', nothing: 'No hi ha res per llegir en aquesta pàgina.',
    interview: 'Comencem el registre.', note: 'Grava ara la teva nota. Quan acabis, toca «Atura i desa».',
    stop: 'D’acord.', unknown: 'No t’he entès. Digues «ajuda» per saber què pots dir.',
    end: 'D’acord, deixo d’escoltar.', listening: 'T’escolto. Digues «acaba» per acabar.',
    broken: 'El reconeixement de veu no respon. Toca el micròfon per tornar-ho a provar.',
    unheard: 'No t’he sentit. Toca el micròfon i torna-ho a provar.', unsupported: 'Aquest navegador no reconeix la veu.',
    noConsent: 'Per fer servir la veu, activa «Assistent de veu» a Permisos.',
    noAssistant: 'Per respondre les preguntes en veu alta, activa «Assistent de veu» a Permisos.',
    help: 'Pots dir: obre l’historial, la previsió, els comptes o el resum per a la visita. Llegeix la pàgina. Comença el registre. Grava una nota. Torna enrere. I quan vulguis, digues acaba.',
  },
  es: {
    go: name => `Abro ${name}.`, here: name => `Ya estás en ${name}.`, back: 'Vuelvo atrás.',
    read: 'Te leo la página.', nothing: 'No hay nada que leer en esta página.',
    interview: 'Empecemos el registro.', note: 'Graba ahora tu nota. Cuando acabes, toca «Atura i desa».',
    stop: 'De acuerdo.', unknown: 'No te he entendido. Di «ayuda» para saber qué puedes decir.',
    end: 'De acuerdo, dejo de escuchar.', listening: 'Te escucho. Di «termina» para acabar.',
    broken: 'El reconocimiento de voz no responde. Toca el micrófono para volver a probar.',
    unheard: 'No te he oído. Toca el micrófono y vuelve a probar.', unsupported: 'Este navegador no reconoce la voz.',
    noConsent: 'Para usar la voz, activa «Assistent de veu» en Permisos.',
    noAssistant: 'Para responder las preguntas en voz alta, activa «Assistent de veu» en Permisos.',
    help: 'Puedes decir: abre el historial, la previsión, las cuentas o el resumen para la visita. Lee la página. Empieza el registro. Graba una nota. Vuelve atrás. Y cuando quieras, di termina.',
  },
  en: {
    go: name => `Opening ${name}.`, here: name => `You are already on ${name}.`, back: 'Going back.',
    read: 'Reading the page.', nothing: 'There is nothing to read on this page.',
    interview: 'Let’s start the check-in.', note: 'Record your note now. When you finish, tap “Atura i desa”.',
    stop: 'Okay.', unknown: 'Sorry, I didn’t understand. Say “help” to hear what you can say.',
    end: 'Okay, I’ll stop listening.', listening: 'I’m listening. Say “end” to finish.',
    broken: 'Speech recognition is not responding. Tap the microphone to try again.',
    unheard: 'I didn’t hear anything. Tap the microphone and try again.', unsupported: 'This browser does not recognise speech.',
    noConsent: 'To use your voice, turn on “Assistent de veu” in Permissions.',
    noAssistant: 'To answer the questions aloud, turn on “Assistent de veu” in Permissions.',
    help: 'You can say: open the history, the forecast, the expenses or the visit summary. Read the page. Start the check-in. Record a note. Go back. And when you are done, say end.',
  },
  zh: {
    go: name => `打开${name}。`, here: name => `你已经在${name}了。`, back: '返回上一页。',
    read: '我来读这一页。', nothing: '这一页没有可以读的内容。',
    interview: '我们开始今天的记录。', note: '现在开始录音。说完后请点「Atura i desa」。',
    stop: '好的。', unknown: '没听懂。说「帮助」可以听到能说什么。',
    end: '好的，我不听了。', listening: '我在听。说「结束」就退出。',
    broken: '语音识别没有响应。请点麦克风再试一次。',
    unheard: '没听到声音。请点麦克风再试一次。', unsupported: '这个浏览器不支持语音识别。',
    noConsent: '要用语音操作，请先在权限页打开「Assistent de veu」。',
    noAssistant: '要用语音回答问题，请先在权限页打开「Assistent de veu」。',
    help: '你可以说：打开历史记录、疲劳预测、账本或就诊摘要；读一下这一页；开始记录；录一段语音笔记；返回。不用了就说结束。',
  },
}

export const repliesFor = code => REPLIES[language(code)]

// Splits what is on screen into speakable pieces within `max` characters,
// cutting at a piece boundary so a sentence is never broken.
export function speakableText(pieces, max = 700) {
  const seen = new Set()
  let text = ''
  for (const raw of pieces) {
    const piece = String(raw ?? '').replace(/\s+/g, ' ').trim()
    if (!piece || seen.has(piece)) continue
    seen.add(piece)
    const next = !text ? piece : `${text}${/[.!?:。！？]$/.test(text) ? '' : '.'} ${piece}`
    if (next.length > max) break
    text = next
  }
  return text
}
