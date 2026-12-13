// Switch for the whole-app voice control. Set to false to remove the
// microphone button everywhere; `?veu=0` in the address hides it for one visit.
export const VOICE_CONTROL_ENABLED = true

export function voiceControlEnabled(search = globalThis.location?.search ?? '') {
  return VOICE_CONTROL_ENABLED && new URLSearchParams(search).get('veu') !== '0'
}
