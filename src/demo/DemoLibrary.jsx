import { useRef, useState } from 'react'
import { SCENARIOS } from './scenarios.js'

export default function DemoLibrary({ profiles, onChange }) {
  const [id, setId] = useState('laia')
  const [feedback, setFeedback] = useState(null)
  const dialog = useRef(null)
  const { active, busy, error } = profiles

  async function load() {
    onChange()
    const next = await profiles.loadDemo(id)
    if (next) setFeedback({ personId: next.activePersonId, text: 'Escenari carregat.' })
  }

  async function reset() {
    dialog.current.close()
    onChange()
    const next = await profiles.resetDemo(active.personId)
    if (next) setFeedback({ personId: next.activePersonId, text: 'Escenari restablert.' })
  }

  return <details className="demo-library">
    <summary>Perfils de demostració</summary>
    <p>La Laia i en Marc tenen 90 dies d’història sintètica. Els registres es carreguen quan actives el diari de salut. El perfil nou comença buit.</p>
    <div className="profile-actions">
      <label>Escenari
        <select value={id} onChange={event => setId(event.target.value)}>
          {SCENARIOS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <button type="button" disabled={busy || !!error} onClick={load}>Carrega l’escenari</button>
      {active?.demo && <button type="button" className="secondary-action" disabled={busy || !!error}
        onClick={() => dialog.current.showModal()}>Restableix l’escenari</button>}
    </div>
    {feedback && feedback.personId === active?.personId && <p role="status">{feedback.text}</p>}
    {active?.demo && <dialog className="consent-dialog" ref={dialog} key={active.personId} aria-labelledby="reset-title">
      <h2 id="reset-title">Vols restablir {active.name}?</h2>
      <p>Es perdran els canvis fets a l’escenari i tornaràs a la data inicial. Es conservaran els teus permisos.</p>
      <div className="consent-dialog-actions">
        <button autoFocus type="button" onClick={() => dialog.current.close()}>Cancel·la</button>
        <button type="button" disabled={busy || !!error} onClick={reset}>Confirma el restabliment</button>
      </div>
    </dialog>}
  </details>
}
