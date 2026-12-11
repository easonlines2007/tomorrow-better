export default function ProfilePanel({ profiles, active, busy, error, reload, create, select }) {
  return (
    <section className="profile-panel" aria-labelledby="profiles-title">
      <div>
        <h2 id="profiles-title">Perfils locals</h2>
        <p>{active && !active.consentDecisions?.length
          ? 'Tots els usos comencen desactivats. Pots triar-los per separat.'
          : 'Els perfils són sintètics. Aquest navegador recorda quin has triat.'}</p>
        {active && <a className="consent-back" href="#permisos">Permisos i dades</a>}
      </div>
      {error ? (
        <div className="profile-retry">
          <p role="alert">{error}</p>
          <button type="button" onClick={reload}>Torna-ho a provar</button>
        </div>
      ) : (
        <div className="profile-actions" aria-busy={busy}>
          {active && <label>Perfil actiu
            <select value={active.personId} onChange={event => select(event.target.value)} disabled={busy}>
              {profiles.map(profile => <option key={profile.personId} value={profile.personId}>{profile.name}</option>)}
            </select>
          </label>}
          <button type="button" onClick={create} disabled={busy}>
            <span aria-hidden="true">+</span> Crea un perfil
          </button>
        </div>
      )}
    </section>
  )
}
