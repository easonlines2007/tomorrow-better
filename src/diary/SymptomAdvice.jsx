import { t } from '../language.js'
import { guidance } from './symptomChanges.js'

export default function SymptomAdvice({ flags, outlook }) {
  const level = guidance(flags)
  const showHeat = outlook && Number.isFinite(outlook.highC)
  if (!level && !showHeat) return null
  return <aside className="symptom-advice" role={level === 'emergency' ? 'alert' : 'status'}>
    {level === 'emergency' && <p><strong>{t('Demana ajuda urgent ara. A la UE, truca al')} <a href="tel:112">112</a>.</strong></p>}
    {level === 'clinical' && <p><strong>{t('Contacta avui amb el teu equip d’EM o el centre de salut. No esperis que passin 24 hores si tens símptomes nous o molt més intensos.')}</strong></p>}
    {level === 'heat' && <p>{t('La calor pot empitjorar temporalment símptomes coneguts (pseudobrot). Busca un lloc fresc. Si no milloren o et preocupen, contacta amb el teu equip d’EM.')}</p>}
    {showHeat && level !== 'emergency' && <p>{t('Has registrat sensibilitat a la calor. Màxima prevista el')} {outlook.day} · {Math.round(outlook.highC)} °C.
      {' '}{t('Si la calor et fa empitjorar, preveu pauses en un lloc fresc.')}</p>}
    <p>{t('La puntuació de fatiga no pot identificar ni descartar un brot.')}</p>
  </aside>
}
