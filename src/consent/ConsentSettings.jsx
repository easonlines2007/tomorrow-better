import { t } from '../language.js'
import { useRef } from 'react'
import { isConsentGranted } from './permissions.js'
import './settings.css'

const purposes = [
  { key: 'diary', title: 'Diari de salut', description: 'Desa el diari en aquest navegador.' },
  { key: 'assistant', title: 'Assistent de veu', description: 'El navegador pot enviar àudio al servei de reconeixement de veu. El text es processa aquí. Les correccions es recorden en aquest dispositiu fins que esborris el diccionari o retiris el permís.' },
  { key: 'ledger', title: 'Llibre de comptes familiar', description: 'Desar les despeses, els ajuts i les hores de cura de la família en aquest navegador.' },
  { key: 'weather', title: 'Temps de la ciutat', description: 'Afegeix el temps de la ciutat que triïs a la previsió amb Open-Meteo.' },
  { key: 'research', title: 'Ús per a la recerca', description: 'Permetre que les dades sintètiques d’un perfil de demostració s’incloguin en un CSV local per a la recerca.' },
]

export default function ConsentSettings({ profile, busy, error, onToggle, onClear, onRetry }) {
  const confirmation = useRef(null)
  const unavailable = busy || Boolean(error)

  return (
    <section className="consent-settings" aria-labelledby="consent-title">
      <a className="consent-back" href="#"><span aria-hidden="true">←</span> {t("Torna al quadern")}</a>
      <div className="consent-layout">
        <header className="consent-heading">
          <p className="genre">{t(profile.name)}</p>
          <h1 id="consent-title">{t("Permisos i dades")}</h1>
          <p>{t("Tria quins usos autoritzes per a aquest perfil. Cada canvi es desa al moment i pots retirar qualsevol permís quan vulguis.")}</p>
          <p>{t('Les dades es xifren en aquest navegador. La clau es desa al mateix navegador. Els fitxers exportats no estan xifrats.')}</p>
        </header>
        <div className="consent-controls">
          {error && <div className="consent-error">
            <p role="alert">{t(error)}</p>
            <button type="button" onClick={onRetry} disabled={busy}>{t("Torna-ho a provar")}</button>
          </div>}
          <fieldset className="consent-options" disabled={unavailable} aria-busy={busy}>
            <legend>{t("Usos de les dades")}</legend>
            {purposes.map(({ key, title, description }) => {
              const enabled = isConsentGranted(profile, key)
              if (key === 'research' && !profile.demo) return null
              return (
                <label key={key} className="consent-row">
                  <span className="consent-copy">
                    <strong id={`consent-${key}-title`}>{t(title)}</strong>
                    <span id={`consent-${key}-description`}>{t(key === 'weather' && profile.demo ? 'Mostra de Barcelona o temps d’una ciutat amb Open-Meteo.' : description)}</span>
                  </span>
                  <span className="consent-state">
                    <input type="checkbox" role="switch" checked={enabled}
                      aria-labelledby={`consent-${key}-title`}
                      aria-describedby={`consent-${key}-description`}
                      onChange={event => onToggle(profile.personId, key, event.target.checked)} />
                    <span aria-hidden="true">{enabled ? t('Activat') : t('Desactivat')}</span>
                  </span>
                </label>
              )
            })}
          </fieldset>
          <section className="consent-removal" aria-labelledby="removal-title">
            <h2 id="removal-title">{t("Esborrat del perfil")}</h2>
            <p>{t("Pots eliminar")} {t(profile.name)} {t("i totes les seves dades d’aquest navegador.")}</p>
            <button type="button" className="consent-remove" disabled={unavailable}
              onClick={() => confirmation.current.showModal()}>{t("Esborra el perfil")}</button>
          </section>
        </div>
      </div>
      <dialog ref={confirmation} className="consent-dialog" aria-labelledby="confirm-title" aria-describedby="confirm-description">
        <h2 id="confirm-title">{t("Vols esborrar")} {t(profile.name)}?</h2>
        <p id="confirm-description">{t("S’eliminaran definitivament aquest perfil, els seus registres, plans, dades meteorològiques, dades del llibre de comptes i permisos d’aquest navegador.")}</p>
        <div className="consent-dialog-actions">
          <button type="button" autoFocus onClick={() => confirmation.current.close()}>{t("Cancel·la")}</button>
          <button type="button" className="consent-remove" disabled={unavailable} onClick={() => {
            confirmation.current.close()
            onClear(profile.personId)
          }}>{t("Confirma l’esborrat")}</button>
        </div>
      </dialog>
    </section>
  )
}
