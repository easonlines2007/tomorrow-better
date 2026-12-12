export const CONSENT_VERSION = 1
export const CONSENT_PURPOSES = Object.freeze(['diary', 'ledger', 'weather', 'research', 'assistant'])

export function latestDecision(profile, purpose) {
  const decisions = profile?.consentDecisions
  if (!CONSENT_PURPOSES.includes(purpose) || !Array.isArray(decisions)) return null
  // Transaction order also distinguishes changes made at the same clock time.
  return decisions.findLast(decision => decision?.purpose === purpose) ?? null
}

export function isConsentGranted(profile, purpose) {
  const decision = latestDecision(profile, purpose)
  return decision?.version === CONSENT_VERSION && decision.enabled === true
}

export function initialPermissions(purposes) {
  return purposes.map(purpose => ({
    purpose, enabled: true, version: CONSENT_VERSION, decidedAt: new Date().toISOString(),
  }))
}
