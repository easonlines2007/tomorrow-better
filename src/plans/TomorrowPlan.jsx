import { useEffect, useRef, useState } from 'react'
import { getPlan, planKinds, planTimes, savePlan } from './planStore.js'

export default function TomorrowPlan({ personId, day, onChange, Heading = 'h3' }) {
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
    }).catch(() => { if (active) setStatus('No s’ha pogut llegir el pla.') })
      .finally(() => { if (active) setBusy(false) })
    return () => { active = false }
  }, [personId, day])

  async function save(plan) {
    if (busy) return
    setBusy(true)
    try {
      setValue(await savePlan(personId, day, plan))
      if (!plan) submit.current?.focus()
      setStatus(plan ? 'Pla desat.' : 'Pla cancel·lat.')
      onChange?.()
    } catch {
      setStatus('No s’ha pogut desar el pla. Comprova el perfil i la data.')
    } finally { setBusy(false) }
  }

  return <section className="tomorrow-plan">
    <Heading>Pla per a demà</Heading>
    {value && <p>{planKinds[value.kind]} · {planTimes[value.time]}</p>}
    <form className="feature-form" onSubmit={event => { event.preventDefault(); save({ kind, time }) }}>
      <label htmlFor="plan-kind">Què vols fer?</label>
      <select id="plan-kind" value={kind} onChange={event => setKind(event.target.value)}>
        {Object.entries(planKinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <label htmlFor="plan-time">Moment del dia</label>
      <select id="plan-time" value={time} onChange={event => setTime(event.target.value)}>
        {Object.entries(planTimes).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <div className="form-actions"><button ref={submit} aria-disabled={busy}>Desa el pla</button>
        {value && <button type="button" aria-disabled={busy} onClick={() => save(null)}>Cancel·la el pla</button>}</div>
    </form>
    <p role="status">{status}</p>
  </section>
}
