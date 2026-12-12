import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offlineBuild } from './scripts/offlineBuild.js'

// The voice assistant's server (npm run assistant) keeps the Anthropic key out of the browser.
const proxy = { '/api': `http://127.0.0.1:${process.env.ASSISTANT_PORT ?? 8787}` }

export default defineConfig({
  plugins: [react(), offlineBuild()],
  server: { proxy },
  preview: { proxy },
})
