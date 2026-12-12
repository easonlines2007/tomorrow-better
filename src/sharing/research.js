import { pairedEntries, environmentKeys } from '../prediction/review.js'
import { validDay } from '../ledger/ledger.js'

export const researchColumns = [
  ['date', 'Data local de Madrid · AAAA-MM-DD'],
  ['symptom_count', 'Nombre de símptomes marcats · 0 si no n’hi ha'],
  ['fatigue_score_0_4', 'Fatiga · 0 gens, 4 molta'],
  ['sleep_score_0_2', 'Qualitat del son · 0 dolenta, 2 bona'],
  ['stress_score_0_2', 'Estrès · 0 baix, 2 alt'],
  ['activity_score_0_2', 'Activitat · 0 baixa, 2 alta'],
]

export const additionalColumns = [
  ['fatigue_1_10', 'Fatiga actual · 1–10'], ['stress_1_5', 'Estrès actual · 1–5'],
  ['sleep_hours', 'Son · h'], ['resting_bpm', 'Pols en repòs · bpm'],
  ['steps', 'Passos'], ['wrist_delta_c', 'Canvi de temperatura al canell · °C'],
  ['target_date', 'Dia previst'], ['base_1_10', 'Previsió de sis dades'],
  ['forecast_1_10', 'Previsió desada'], ['actual_1_10', 'Fatiga registrada l’endemà'],
  ['error_points', 'Previsió menys registre · punts'], ['absolute_error', 'Error absolut'],
]
export const weatherColumns = [
  ['temperature_c', 'Temperatura · °C'], ['humidity_pct', 'Humitat · %'],
  ['pressure_hpa', 'Pressió · hPa'], ['max_6h_c', 'Canvi màxim en 6 h · °C'],
  ['daylight_h', 'Hores de llum'], ['tomorrow_temperature_c', 'Temperatura prevista · °C'],
  ['tomorrow_humidity_pct', 'Humitat prevista · %'], ['tomorrow_pressure_hpa', 'Pressió prevista · hPa'],
  ['tomorrow_max_6h_c', 'Canvi previst en 6 h · °C'], ['tomorrow_daylight_h', 'Hores de llum de demà'],
  ['weather_source', 'Font meteorològica'], ['outlook_date', 'Data de la previsió meteorològica'],
]

export function columnsFor({ extended, weather }) {
  return [...researchColumns, ...(extended ? additionalColumns : []), ...(extended && weather ? weatherColumns : [])]
}

const numeric = value => Number.isFinite(value) ? Math.round(value * 1000) / 1000 : ''

function extendedValues(pair, weather) {
  if (!pair) return additionalColumns.concat(weather ? weatherColumns : []).map(() => '')
  const { six, actual, targetDay } = pair
  // Withholding weather also withholds scores derived from that weather.
  const forecast = weather || !pair.forecast?.environment ? pair.forecast : null
  const error = forecast ? pair.error : null
  const values = [six.fatigue, six.stress, six.sleep, six.pulse, six.steps, six.skin].map(numeric)
  values.push(targetDay, numeric(pair.forecast?.base), numeric(forecast?.predicted), numeric(actual),
    numeric(error), error == null ? '' : numeric(Math.abs(error)))
  if (weather) {
    for (const data of [forecast?.environment, forecast?.tomorrow]) {
      values.push(...environmentKeys.map(key => numeric(data?.[key])))
    }
    values.push(['demo', 'open-meteo'].includes(forecast?.weatherSource) ? forecast.weatherSource : '',
      validDay(forecast?.tomorrow?.day) ? forecast.tomorrow.day : '')
  }
  return values
}

const score = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : ''

export function researchCsv(records, options = {}) {
  const pairs = new Map(pairedEntries(records).map(row => [row.day, row]))
  const rows = records.filter(record => validDay(record.localDay))
    .sort((a, b) => a.localDay.localeCompare(b.localDay))
    .flatMap(record => {
      const last = record.revisions.at(-1)?.answers
      return last ? [[record.localDay, Array.isArray(last.symptoms) ? last.symptoms.length : '',
        score(last.fatigue, 4), score(last.sleep, 2), score(last.stress, 2), score(last.activity, 2),
        ...(options.extended ? extendedValues(pairs.get(record.localDay), options.weather) : [])]] : []
    })
  return {
    count: rows.length, csv: [columnsFor(options).map(([name]) => name), ...rows].map(row => row.join(',')).join('\r\n') + '\r\n',
  }
}
