import { createServer } from 'node:http'
import { createCheckInHandler } from './checkInAssistant.js'

// Holds the Anthropic credentials so they never reach the browser. Vite's dev
// and preview servers forward /api here (vite.config.js).
const port = Number(process.env.ASSISTANT_PORT ?? 8787)
const checkIn = createCheckInHandler()

createServer((req, res) => {
  if (req.url === '/api/check-in-assistant') return checkIn(req, res)
  res.writeHead(404).end()
}).listen(port, '127.0.0.1', () => {
  console.log(`Check-in assistant listening on http://127.0.0.1:${port}`)
})
