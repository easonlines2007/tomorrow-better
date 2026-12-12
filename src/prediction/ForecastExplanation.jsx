import { t, localized } from '../language.js'
import { watchFields } from '../wearable/wearableData.js'

const number = localized(Intl.NumberFormat, { maximumFractionDigits: 2 })
const units = { fatigue: '/10', stress: '/5', ...Object.fromEntries(watchFields.map(field => [field.key, field.unit])) }

function measurement(item, estimate) {
  if (item.key === 'bias') return t('{n} comparacions').replace('{n}', estimate.personal.count)
  if (item.key === 'daylight') return number.format(estimate.personal.daylight) + ' ' + t('h')
  if (item.key === 'weather') {
    const temperature = estimate.weatherFactors.find(f => f.key === 'temperatureC')
    return temperature && number.format(temperature.value) + ' °C'
  }
  return number.format(item.value) + ' ' + t(units[item.key])
}

const labels = {
  fatigue: 'la fatiga actual', stress: 'l’estrès', sleep: 'el son', pulse: 'el pols en repòs',
  skin: 'la temperatura del canell', steps: 'els passos', weather: 'el temps de la ciutat',
  bias: 'el teu historial', daylight: 'les hores de llum',
}

const symbols = {
  sleep: 'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12M17 3v6m-3-3h6',
  fatigue: 'M5 6h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2ZM23 10v4M7 10v4',
  steps: 'M13 3h.1M6 12l4-5h4l3 5h4M13 8l-2 6 5 3v5M10 15l-2 4H3',
  stress: 'M14 2 4 14h7l-1 8 10-12h-7Z',
  skin: 'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 17v-6',
  daylight: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  weather: 'M6 19a5 5 0 1 1 1-10 7 7 0 0 1 14 2 4 4 0 0 1-2 8Z',
  bias: 'M4 20h16M6 16v-6m6 6V4m6 12V8',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
}

export default function ForecastExplanation({ estimate, compact = false, illustrated = false }) {
  const effects = [
    ...estimate.factors,
    { key: 'weather', contribution: estimate.weatherFactors?.reduce((sum, f) => sum + f.contribution, 0) },
    { key: 'bias', contribution: estimate.personal.bias },
    { key: 'daylight', contribution: estimate.personal.daylightChange },
  ].filter(item => Math.abs(item.contribution) >= 0.05)
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
  if (!effects.length) return null
  const upward = effects.find(item => item.contribution > 0)
  const downward = effects.find(item => item.contribution < 0)
  if (compact) return <div className="forecast-factors">
    {[upward, downward].filter(Boolean).map(item => {
      const positive = item.contribution > 0
      return <span key={item.key} className={positive ? 'up' : 'down'}>
        {illustrated && <svg viewBox="0 0 24 24" width="25" height="25" stroke="currentColor" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" fill="none" aria-hidden="true"><path d={symbols[item.key]} /></svg>}
        <b><span aria-hidden="true">{positive ? '↑' : '↓'}</span>
          {illustrated && <> {number.format(Math.abs(item.contribution))} {t('punts')}</>}
        </b>
        <span className="visually-hidden">{positive ? t('Apuja la previsió') : t('Abaixa la previsió')} </span>
        {t(labels[item.key])}
        {illustrated && <strong>{measurement(item, estimate)}</strong>}
      </span>
    })}
  </div>
  return <p className="prediction-context">
    {upward && <>{t('El factor que més apuja la previsió és')} {t(labels[upward.key])}. </>}
    {downward && <>{t('El factor que més abaixa la previsió és')} {t(labels[downward.key])}.</>}
  </p>
}
