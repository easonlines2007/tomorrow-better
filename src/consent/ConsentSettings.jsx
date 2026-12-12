import { useRef } from 'react'
import { isConsentGranted, latestDecision } from './permissions.js'
import './settings.css'

const purposes = [
  { key: 'diary', title: 'Diari de salut', description: 'Desar els registres de símptomes i benestar en aquest navegador.' },
  { key: 'ledger', title: 'Llibre de comptes familiar', description: 'Desar les despeses, els ajuts i les hores de cura de la família en aquest navegador.' },
  { key: 'weather', title: 'Temps de la ciutat', description: 'Consultar el temps de la ciutat que triïs i utilitzar-lo al diari.' },
  { key: 'research', title: 'Ús per a la recerca', description: 'Permetre que les dades sintètiques d’un perfil de demostració s’incloguin en un CSV local per a la recerca.' },
  { key: 'assistant', title: 'Assistent de veu', description: 'Omplir el registre parlant. El navegador converteix la veu en text amb el seu propi servei de reconeixement (a Chrome, de Google). L’app llegeix aquest text en aquest dispositiu per proposar les respostes; no l’envia enlloc. Tu revises les propostes abans de desar. Quan corregeixes una proposta, l’assistent recorda aquella expressió només en aquest dispositiu; si retires el permís, l’oblida. Opcionalment pots descarregar un model d’IA gratuït que funciona dins del mòbil.' },
]

const formatDecisionTime = new Intl.DateTimeFormat('ca-ES', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Europe/Madrid',
})

export default function ConsentSettings({ profile, busy, error, onToggle, onClear, onRetry }) {
  const confirmation = useRef(null)
  const unavailable = busy || Boolean(error)

  return (
    <section className="consent-settings" aria-labelledby="consent-title">
      <a className="consent-back" href="#"><span aria-hidden="true">←</span> Torna al quadern</a>
      <div className="consent-layout">
        <header className="consent-heading">
          <p className="genre">{profile.name}</p>
          <h1 id="consent-title">Permisos i dades</h1>
          <p>Tria quins usos autoritzes per a aquest perfil. Cada canvi es desa al moment i pots retirar qualsevol permís quan vulguis.</p>
        </header>
        <div className="consent-controls">
          {error && <div className="consent-error">
            <p role="alert">{error}</p>
            <button type="button" onClick={onRetry} disabled={busy}>Torna-ho a provar</button>
          </div>}
          <fieldset className="consent-options" disabled={unavailable} aria-busy={busy}>
            <legend>Usos de les dades</legend>
            {purposes.map(({ key, title, description }) => {
              const enabled = isConsentGranted(profile, key)
              const decision = latestDecision(profile, key)
              return (
                <label key={key} className="consent-row">
                  <span className="consent-copy">
                    <strong id={`consent-${key}-title`}>{title}</strong>
                    <span id={`consent-${key}-description`}>{description}</span>
                    {decision && <small>
                      Darrera tria desada · <time dateTime={decision.decidedAt}>
                        {formatDecisionTime.format(new Date(decision.decidedAt))}
                      </time> · v{decision.version}
                    </small>}
                  </span>
                  <span className="consent-state">
                    <input type="checkbox" role="switch" checked={enabled}
                      aria-labelledby={`consent-${key}-title`}
                      aria-describedby={`consent-${key}-description`}
                      onChange={event => onToggle(profile.personId, key, event.target.checked)} />
                    <span aria-hidden="true">{enabled ? 'Activat' : 'Desactivat'}</span>
                  </span>
                </label>
              )
            })}
          </fieldset>
          <section className="consent-removal" aria-labelledby="removal-title">
            <h2 id="removal-title">Esborrat del perfil</h2>
            <p>Pots eliminar {profile.name} i totes les seves dades d’aquest navegador.</p>
            <button type="button" className="consent-remove" disabled={unavailable}
              onClick={() => confirmation.current.showModal()}>Esborra el perfil</button>
          </section>
        </div>
      </div>
      <dialog ref={confirmation} className="consent-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-description">
        <h2 id="confirm-title">Vols esborrar {profile.name}?</h2>
        <p id="confirm-description">S’eliminaran definitivament aquest perfil, els seus registres, plans, dades meteorològiques, dades del llibre de comptes i permisos d’aquest navegador.</p>
        <div className="consent-dialog-actions">
          <button type="button" autoFocus onClick={() => confirmation.current.close()}>Cancel·la</button>
          <button type="button" className="consent-remove" disabled={unavailable} onClick={() => {
            confirmation.current.close()
            onClear(profile.personId)
          }}>Confirma l’esborrat</button>
        </div>
      </dialog>
    </section>
  )
}
