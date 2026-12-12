import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offlineBuild } from './scripts/offlineBuild.js'

export default defineConfig({
  plugins: [react(), offlineBuild()],
})
