export const changes = {
  heat: 'La calor ha empitjorat símptomes coneguts',
  newOrWorse: 'Tinc símptomes nous o molt més intensos',
  persistent: 'Fa 24 hores o més que no milloren',
  severe: 'Tinc símptomes sobtats i greus',
}

export function guidance(flags = []) {
  if (flags.includes('severe')) return 'emergency'
  if (flags.includes('newOrWorse') || flags.includes('persistent')) return 'clinical'
  if (flags.includes('heat')) return 'heat'
  return null
}
