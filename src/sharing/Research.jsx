import { t } from '../language.js'
import { useState } from 'react'
import { isConsentGranted } from '../consent/permissions.js'
import { columnsFor } from './research.js'
import { readResearchCsv } from './researchStore.js'

export default function Research({ profile }) {
  const [preview, setPreview] = useState(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const allowed = profile.demo && isConsentGranted(profile, 'diary') && isConsentGranted(profile, 'research')
  const [selection, setSelection] = useState(null)
  const extended = allowed && selection?.profile === profile && selection.extended
  const weatherAllowed = isConsentGranted(profile, 'weather')
  const weather = extended && weatherAllowed && selection.weather
  const options = { extended, weather }
  function select(next) {
    setPreview(null)
    setMessage('')
    setSelection({ profile, ...next })
  }
  const current = allowed && preview?.profile === profile && preview.selection === selection ? preview.data : null

  async function prepare(download) {
    setBusy(true)
    setMessage('')
    try {
      const data = await readResearchCsv(profile.personId, options)
      setPreview({ profile, data, selection })
      if (download) {
        const url = URL.createObjectURL(new Blob([data.csv], { type: 'text/csv;charset=utf-8' }))
        const link = document.createElement('a')
        link.href = url
        link.download = 'mostra-sintetica.csv'
        link.click()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
        setMessage(t('Fitxer preparat.'))
      }
    } catch {
      setPreview(null)
      setMessage(t('L’exportació requereix un perfil de demostració i els permisos vigents de diari i recerca.'))
    } finally { setBusy(false) }
  }

  return <>
    <a className="consent-back" href="#">{t("Torna al quadern")}</a>
    <h1 className="route-heading">{t("Recerca amb dades sintètiques")}</h1>
    <section className="feature-card">
      <p>{t("Genera al navegador un CSV amb la versió més recent de cada dia del perfil de demostració. El fitxer conté dates i respostes codificades. Tu decideixes si el comparteixes.")}</p>
      <p>{t('Les cel·les buides indiquen dades absents o excloses. Els camps addicionals només s’inclouen amb la teva selecció.')}</p>
      {allowed && <fieldset className="feature-form page-fields" disabled={busy}>
        <legend>{t('Camps opcionals per a aquesta exportació')}</legend>
        <label><input type="checkbox" checked={extended}
          onChange={event => select({ extended: event.target.checked, weather: false })} /> {t('Inclou les sis dades, les previsions i els errors')}</label>
        {extended && weatherAllowed && <label><input type="checkbox" checked={weather}
          onChange={event => select({ extended, weather: event.target.checked })} /> {t('Inclou el temps i les puntuacions que en depenen')}</label>}
      </fieldset>}
      <details><summary>{t('Columnes del fitxer')}</summary>
      <dl className="research-columns">{columnsFor(options).map(([key, description]) => <div key={key}>
        <dt><code>{key}</code></dt><dd>{t(description)}</dd>
      </div>)}</dl></details>
      {allowed ? <div className="form-actions">
        <button type="button" disabled={busy} onClick={() => prepare(false)}>{t("Previsualitza el CSV")}</button>
        <button type="button" disabled={busy || !current} onClick={() => prepare(true)}>{t("Descarrega el CSV")}</button>
      </div> : <p>{!profile.demo ? t('Selecciona un perfil de demostració per preparar una mostra.')
        : <>{t("Activa el diari i l’ús per a la recerca a")} <a href="#permisos">{t("Permisos i dades")}</a>.</>}</p>}
      {current && <><p>{current.count} {t("files disponibles.")}</p><pre className="csv-preview">
        {[current.csv.split('\r\n')[0], ...current.csv.trimEnd().split('\r\n').slice(1).slice(-6)].join('\n')}
      </pre></>}
      {message && <p role="status">{t(message)}</p>}
    </section>
  </>
}
