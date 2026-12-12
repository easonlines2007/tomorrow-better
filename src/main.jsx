import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans/wght.css'
import '@fontsource/dm-serif-text/latin-400.css'
import '@fontsource/dm-serif-text/latin-400-italic.css'
import App from './App.jsx'
import './styles.css'
import './journal.css'
import './mobile.css'
import './motion.css'

import { language } from './language.js'

document.documentElement.lang = language
createRoot(document.getElementById('root')).render(<App />)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {
    // The app remains usable online when the browser restricts storage.
  })
}
