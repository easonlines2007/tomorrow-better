export const predictionDirections = {
  higher: 'Per sobre del que és habitual',
  similar: 'Similar al que és habitual',
  lower: 'Per sota del que és habitual',
}

export function roundScoreDistribution(distribution, highFatigueProbability, highFatigueMin) {
  let tail = 0
  let previousPercent = 0
  return distribution.reduceRight((rounded, probability, score) => {
    tail += probability
    // Round cumulative probabilities so the visible scores add up to the visible risk.
    const tailPercent = score === highFatigueMin ? Math.round(highFatigueProbability * 100) : Math.round(tail * 100)
    rounded[score] = (tailPercent - previousPercent) / 100
    previousPercent = tailPercent
    return rounded
  }, [])
}
