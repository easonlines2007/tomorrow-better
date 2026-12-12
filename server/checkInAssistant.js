import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'

export const MAX_TRANSCRIPT_CHARS = 2000

// Labels instead of numbers keep the model's choice readable and let the
// browser map them to the same indices the form uses (src/assistant/suggestions.js).
const level = values => z.enum(values).nullable()
export const CheckInReading = z.object({
  symptoms: z.array(z.enum(['none', 'fatigue', 'pain', 'tingling', 'stiffness', 'other'])).nullable()
    .describe('null if symptoms are not mentioned; ["none"] only if the person says they have no symptoms.'),
  fatigue: level(['0', '1', '2', '3', '4']).describe('0 none, 1 slight, 2 moderate, 3 a lot, 4 extreme / cannot function.'),
  sleep: level(['bad', 'regular', 'good']).describe('Quality of last night\'s sleep.'),
  stress: level(['low', 'moderate', 'high']).describe('Stress today.'),
  activity: level(['low', 'moderate', 'high']).describe('Physical activity today.'),
  evidence: z.array(z.object({
    field: z.enum(['symptoms', 'fatigue', 'sleep', 'stress', 'activity']),
    quote: z.string().describe('The exact words from the transcript that support this answer, at most 8 words.'),
  })),
})

const SYSTEM = `You help a person with multiple sclerosis fill in a short daily check-in by voice.
You receive a speech-to-text transcript, usually in Catalan or Spanish, possibly with recognition errors.
Fill only the answers the person clearly states or strongly implies today. Leave everything else null:
a missing answer is better than a guess, because the patient reviews your suggestions and a wrong one becomes a health record.
Read negations carefully ("no he dormit malament" is not bad sleep). Symptoms are only the listed ones; anything else counts as "other".
For every answer you fill, add one evidence item quoting the transcript. Do not give medical advice or comment on the content.`

export async function readCheckIn(client, transcript) {
  const text = String(transcript ?? '').trim()
  if (!text || text.length > MAX_TRANSCRIPT_CHARS) throw new RangeError('Transcript is empty or too long.')
  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 4000,
    // Extraction from a few sentences: low effort keeps the wait short for a tired patient.
    output_config: { effort: 'low', format: betaZodOutputFormat(CheckInReading) },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    system: SYSTEM,
    messages: [{ role: 'user', content: `<transcript>\n${text}\n</transcript>` }],
  })
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    throw new DOMException('The assistant could not read this transcript.', 'DataError')
  }
  return response.parsed_output
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 16_384) throw new RangeError('Request too large.')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

// Transcripts are health data: they are never logged or stored here.
export function createCheckInHandler(client = new Anthropic()) {
  return async (req, res) => {
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'method' })
    try {
      const { transcript } = await readBody(req)
      sendJson(res, 200, await readCheckIn(client, transcript))
    } catch (error) {
      if (error instanceof RangeError || error instanceof SyntaxError) return sendJson(res, 400, { error: 'input' })
      if (error?.name === 'DataError') return sendJson(res, 422, { error: 'unreadable' })
      if (error instanceof Anthropic.AuthenticationError) {
        console.error('Check-in assistant: missing or invalid Anthropic credentials.')
        return sendJson(res, 503, { error: 'credentials' })
      }
      if (error instanceof Anthropic.RateLimitError) return sendJson(res, 503, { error: 'busy' })
      if (error instanceof Anthropic.APIError) {
        console.error(`Check-in assistant: API error ${error.status}.`)
        return sendJson(res, 502, { error: 'upstream' })
      }
      console.error('Check-in assistant: unexpected failure.')
      return sendJson(res, 500, { error: 'server' })
    }
  }
}
