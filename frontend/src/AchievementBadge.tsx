import { useState } from 'react'

const artwork = new Set([
  'first_water', 'first_meal', 'first_workout', 'streak_3', 'streak_7', 'streak_30', 'streak_100',
  'water_7', 'glasses_100', 'norm_7', 'workouts_10', 'workouts_50', 'measure_4', 'level_5',
  'iron_will_1', 'personal_best_1', 'food_habits_1', 'like_water_1',
])
const evolvingArtwork: Record<string, string> = {
  iron_will: 'iron_will_1', personal_best: 'personal_best_1',
  food_habits: 'food_habits_1', like_water: 'like_water_1',
}

export default function AchievementBadge({ code, fallback, large = false }: { code: string; fallback: string; large?: boolean }) {
  const [unavailable, setUnavailable] = useState('')
  const name = evolvingArtwork[code] ?? code
  const className = `achievement-art${large ? ' achievement-art-large' : ''}`
  if (artwork.has(name)) {
    const original = `/images/achievements/individual/${name}.png`
    if (large || unavailable === name) return <img className={className} src={original} alt="" aria-hidden="true" />
    // Small tiles are at most 76 CSS px (228 at DPR 3); 320px WebP keeps original art intact.
    return <picture style={{display:'contents'}}><source type="image/webp" srcSet={`/images/achievements/thumb/${name}.webp`} />
      <img className={className} src={original} alt="" aria-hidden="true" loading="lazy" decoding="async" onError={() => setUnavailable(name)} />
    </picture>
  }
  if (name === 'future_run' || name === 'future_sleep') return <img className={className} src={`/images/achievements/glass/${name}.webp`} alt="" aria-hidden="true" />
  return <span className={`${className} achievement-art-fallback`} aria-hidden="true">{fallback}</span>
}
