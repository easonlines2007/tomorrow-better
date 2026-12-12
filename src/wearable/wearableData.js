// Fixed, editable fixtures for synthetic profiles. No device or network access.
export function mockWearable(profile) {
  return profile.demo?.scenarioId === 'marc'
    ? { sleep: 7.8, pulse: 62, steps: 5800, skin: -0.2 }
    : { sleep: 5.5, pulse: 78, steps: 12600, skin: 0.6 }
}

export const watchFields = [
  { key: 'sleep', label: 'Son d’ahir a la nit', unit: 'h' },
  { key: 'pulse', label: 'Pols en repòs', unit: 'bpm' },
  { key: 'steps', label: 'Passos d’avui', unit: 'passos' },
  { key: 'skin', label: 'Canvi de temperatura al canell', unit: '°C' },
]
