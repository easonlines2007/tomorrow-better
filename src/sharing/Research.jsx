import { useState } from 'react'
import { isConsentGranted } from '../consent/permissions.js'
import { researchColumns } from './research.js'
import { readResearchCsv } from './researchStore.js'

export default function Research({ profile }) {
  const [preview, setPreview] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const allowed = profile.demo && isConsentGranted(profile, 'diary') && isConsentGranted(profile, 'research')
  const current = allowed && preview?.profile === profile ? preview.data : null

  async function prepare(download) {
    setBusy(true)
    setMessage('')
    try {
      const data = await readResearchCsv(profile.personId)
      setPreview({ profile, data })
      if (download) {
        const url = URL.createObjectURL(new Blob([data.csv], { type: 'text/csv;charset=utf-8' }))
        const link = document.createElement('a')
        link.href = url
        link.download = 'mostra-sintetica.csv'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setMessage('Fitxer preparat.')
      }
    } catch {
      setPreview(null)
      setMessage('L’exportació requereix un perfil de demostració i els permisos vigents de diari i recerca.')
    } finally { setBusy(false) }
  }

  return <>
    <a className="consent-back" href="#">Torna al quadern</a>
    <h1 className="route-heading">Recerca amb dades sintètiques</h1>
    <section className="feature-card">
      <p>Genera al navegador un CSV amb la versió més recent de cada dia del perfil de demostració.
        El fitxer conté dates i respostes codificades. Tu decideixes si el comparteixes.</p>
      <p>Una cel·la buida indica una resposta omesa. Un dia sense registre no afegeix cap fila.</p>
      <dl className="research-columns">{researchColumns.map(([key, description]) => <div key={key}>
        <dt><code>{key}</code></dt><dd>{description}</dd>
      </div>)}</dl>
      {allowed ? <div className="form-actions">
        <button type="button" disabled={busy} onClick={() => prepare(false)}>Previsualitza el CSV</button>
        <button type="button" disabled={busy || !current} onClick={() => prepare(true)}>Descarrega el CSV</button>
      </div> : <p>{!profile.demo ? 'Selecciona un perfil de demostració per preparar una mostra.'
        : <>Activa el diari i l’ús per a la recerca a <a href="#permisos">Permisos i dades</a>.</>}</p>}
      {current && <><p>{current.count} files disponibles.</p><pre className="csv-preview">
        {current.csv.split('\r\n').slice(0, 7).join('\n')}
      </pre></>}
      {message && <p role="status">{message}</p>}
    </section>
  </>
}
