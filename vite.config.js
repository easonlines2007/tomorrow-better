import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { offlineBuild } from './scripts/offlineBuild.js'

export default defineConfig({
  plugins: [react(), offlineBuild()],
  // The optional on-device model runs in a module worker (src/assistant/modelWorker.js).
  worker: { format: 'es' },
  build: {
    // WebLLM (about 6 MB) gets its own chunk so the offline cache can skip it
    // on phones that never turn the model on (scripts/offlineBuild.js).
    chunkSizeWarningLimit: 7000,
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: 'local-model', test: /node_modules[\\/]@mlc-ai[\\/]/ }] } },
    },
  },
})
