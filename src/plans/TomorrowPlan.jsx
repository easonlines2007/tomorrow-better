import Picker from '../Picker.jsx'
import { t } from '../language.js'
import { useEffect, useRef, useState } from 'react'
import { getPlan, planKinds, planTimes, savePlan } from './planStore.js'

export default function TomorrowPlan({ personId, day, onChange }) {
  const submit = useRef(null)
  const [value, setValue] = useState(null)
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(true)
  const [kind, setKind] = useState('rest')
  const [time, setTime] = useState('afternoon')
  useEffect(() => {
    let active = true
    getPlan(personId).then(plan => {
      if (!active || plan?.day !== day) return
      setValue(plan)
      setKind(plan.kind)
      setTime(plan.time)
    }).catch(() => { if (active) setStatus(t('No s’ha pogut llegir el pla.')) })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [personId, day])

  async function save(plan) {
    if (busy) return
    setBusy(true)
    try {
      setValue(await savePlan(personId, day, plan))
      if (!plan) submit.current?.focus()
      setStatus(plan ? t('Pla desat.') : t('Pla cancel·lat.'))
      onChange?.()
    } catch {
      setStatus(t('No s’ha pogut desar el pla. Comprova el perfil i la data.'))
    } finally { setBusy(false) }
  }

  return <section className="tomorrow-plan">
    {value && <p>{t(planKinds[value.kind])} · {t(planTimes[value.time])}</p>}
    <form className="feature-form" onSubmit={event => { event.preventDefault(); save({ kind, time }) }}>
      <label htmlFor="plan-kind">{t("Què vols fer?")}</label>
      <Picker id="plan-kind" value={kind} onChange={event => setKind(event.target.value)}>
        {Object.entries(planKinds).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
      </Picker>
      <label htmlFor="plan-time">{t("Moment del dia")}</label>
      <Picker id="plan-time" value={time} onChange={event => setTime(event.target.value)}>
        {Object.entries(planTimes).map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}
      </Picker>
      <div className="form-actions"><button ref={submit} aria-disabled={busy}>{t("Desa el pla")}</button>
        {value && <button type="button" aria-disabled={busy} onClick={() => save(null)}>{t("Cancel·la el pla")}</button>}</div>
    </form>
    <p role="status">{t(status)}</p>
  </section>
}
