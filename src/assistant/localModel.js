import { SYMPTOMS } from '../diary/answers.js'
import { normalize } from './localReader.js'

// An optional small language model that runs inside the phone's browser
// (WebLLM on WebGPU). It costs nothing to use: the browser downloads it once
// (about 1 GB) from the public Hugging Face mirror and then reads the
// check-in text offline. Browser transcription may use a remote service.
// Qwen2.5 1.5B Instruct is Apache-2.0 and understands Spanish and Catalan.
export const MODEL_IDS = { f16: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', f32: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC' }
const downloadedKey = 'dema-local-model'

const scales = {
  fatigue: ['0', '1', '2', '3', '4'],
  sleep: ['bad', 'regular', 'good'],
  stress: ['low', 'moderate', 'high'],
  activity: ['low', 'moderate', 'high'],
}
const symptomValues = ['none', ...SYMPTOMS.map(option => option.value)]
const fields = ['symptoms', ...Object.keys(scales)]

// Grammar-constrained output: the model can only answer with these labels.
export const READING_SCHEMA = {
  type: 'object',
  properties: {
    symptoms: { type: 'array', items: { type: 'string', enum: symptomValues } },
    ...Object.fromEntries(Object.entries(scales).map(([key, labels]) => [key, { type: 'string', enum: ['unknown', ...labels] }])),
    evidence: {
      type: 'array',
      items: {
        type: 'object',
        properties: { field: { type: 'string', enum: fields }, quote: { type: 'string' } },
        required: ['field', 'quote'],
      },
    },
  },
  required: [...fields, 'evidence'],
}

export const SYSTEM_PROMPT = `You fill in a daily check-in for a person with multiple sclerosis from what they said, in Catalan, Spanish, English or Chinese.
Answer only what the person clearly said. If a question was not mentioned, answer "unknown" (or [] for symptoms). Never guess.
Watch for negations: "no tinc dolor" / "no me duele" / "it doesn't hurt" / "不疼" means no pain.
- fatigue today: "0" none, "1" a little, "2" moderate, "3" a lot, "4" exhausted or cannot get up.
- sleep last night: "bad", "regular" or "good".
- stress today: "low", "moderate" or "high".
- activity today: "low" (stayed in, rested in bed or on the sofa), "moderate" (a walk, errands, housework), "high" (sport, gym, long walk).
- symptoms: "fatigue", "pain", "tingling" (pins and needles, numbness), "stiffness" (rigidity, spasms), "other" (dizziness, blurred vision, balance problems). Use ["none"] only if they said they have no symptoms.
For every answer that is not "unknown", add an evidence item that copies the person's exact words, in their language.`

// The model can be wrong, so its answers are kept only when the words it
// quotes were really said, and only fill questions the other readers left empty.
export function readingFromModel(output, transcript) {
  let parsed
  try { parsed = JSON.parse(output) } catch { return null }
  if (!parsed || typeof parsed !== 'object') return null
  const said = ` ${normalize(transcript).replace(/[^a-z0-9']+/g, ' ')} `
  const saidChinese = normalize(transcript).replace(/[^㐀-鿿]+/g, '')
  // Words of three letters or more must each have been said; Chinese, which has
  // no spaces, must appear as written.
  const quoted = field => (Array.isArray(parsed.evidence) ? parsed.evidence : []).find(item => {
    if (item?.field !== field || typeof item.quote !== 'string') return false
    const normal = normalize(item.quote)
    const words = normal.replace(/[^a-z0-9']+/g, ' ').split(' ').filter(word => word.length >= 3)
    const chinese = normal.match(/[㐀-鿿]+/g) ?? []
    return words.length + chinese.length > 0
      && words.every(word => said.includes(` ${word} `))
      && chinese.every(run => saidChinese.includes(run))
  })

  const reading = { symptoms: null, fatigue: null, sleep: null, stress: null, activity: null, evidence: [] }
  for (const [field, labels] of Object.entries(scales)) {
    const evidence = labels.includes(parsed[field]) && quoted(field)
    if (evidence) {
      reading[field] = parsed[field]
      reading.evidence.push({ field, quote: evidence.quote.trim() })
    }
  }
  const symptoms = Array.isArray(parsed.symptoms) ? [...new Set(parsed.symptoms.filter(value => symptomValues.includes(value)))] : []
  const symptomEvidence = symptoms.length && quoted('symptoms')
  if (symptomEvidence) {
    reading.symptoms = symptoms.length > 1 ? symptoms.filter(value => value !== 'none') : symptoms
    reading.evidence.push({ field: 'symptoms', quote: symptomEvidence.quote.trim() })
  }
  return reading
}

export async function askModel(engine, transcript) {
  const reply = await engine.chat.completions.create({
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: transcript.slice(0, 2000) }],
    temperature: 0,
    max_tokens: 400,
    response_format: { type: 'json_object', schema: JSON.stringify(READING_SCHEMA) },
  })
  return readingFromModel(reply.choices[0]?.message?.content ?? '', transcript)
}

// Which build this device can run, or null without WebGPU.
export async function modelForDevice() {
  try {
    const adapter = await globalThis.navigator?.gpu?.requestAdapter()
    if (!adapter) return null
    return adapter.features.has('shader-f16') ? MODEL_IDS.f16 : MODEL_IDS.f32
  } catch {
    return null
  }
}

// Remembering the download in localStorage avoids loading WebLLM's code on
// every check-in just to ask whether the model is there.
export function modelDownloaded() {
  try { return globalThis.localStorage?.getItem(downloadedKey) === 'yes' } catch { return false }
}

let engine = null
let loading = null

// Downloads the model the first time, then loads it from the browser cache.
export function loadModel(modelId, onProgress = () => {}) {
  if (engine) return Promise.resolve(engine)
  loading ??= (async () => {
    const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm')
    const worker = new Worker(new URL('./modelWorker.js', import.meta.url), { type: 'module' })
    try {
      engine = await CreateWebWorkerMLCEngine(worker, modelId, {
        initProgressCallback: report => onProgress(report.progress),
        logLevel: 'SILENT',
      })
    } catch (cause) {
      worker.terminate()
      throw cause
    }
    globalThis.localStorage?.setItem(downloadedKey, 'yes')
    return engine
  })().finally(() => { loading = null })
  return loading
}

export async function deleteModel(modelId) {
  await engine?.unload()
  engine = null
  const { deleteModelAllInfoInCache } = await import('@mlc-ai/web-llm')
  await deleteModelAllInfoInCache(modelId)
  globalThis.localStorage?.removeItem(downloadedKey)
}
