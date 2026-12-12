import { plural } from './plural'

export type WorkoutResult = {
  title: string; completedAt: string; minutes: number; sets: number; plannedSets: number | null; tonnage: number; xp: number
  note?: string | null; tip?: string | null
  exercises: { name: string; sets: number; plannedSets: number; reps: number; seconds: number; maxWeight: number }[]
}
const fmt = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 1 })
export function workoutMetrics(result: WorkoutResult) {
  const reps = result.exercises.reduce((n, e) => n + e.reps, 0)
  const seconds = result.exercises.reduce((n, e) => n + e.seconds, 0)
  return [
    { value: fmt(result.minutes), label: 'мин' },
    { value: fmt(result.sets), label: plural(result.sets, 'подход', 'подхода', 'подходов') },
    result.tonnage > 0 ? { value: fmt(result.tonnage), label: 'кг объёма' }
      : reps > 0 ? { value: fmt(reps), label: plural(reps, 'повтор', 'повтора', 'повторов') }
        : { value: fmt(seconds), label: 'сек работы' },
  ]
}
export function workoutCaption(result: WorkoutResult) {
  return `Тренировка завершена · ${result.title}\n${workoutMetrics(result).map(m => `${m.value} ${m.label}`).join(' · ')}\nВыполнено ${result.sets}${result.plannedSets == null ? '' : ` из ${result.plannedSets}`} подходов${result.xp > 0 ? ` · +${result.xp} XP` : ''}\nSETLY`
}

/** Local poster export: real metrics, with no upload or public link. */
export async function createWorkoutCard(result: WorkoutResult, mascotSrc: string): Promise<File> {
  await document.fonts?.ready
  const load = async (src: string) => { const image = new Image(); image.src = src; await image.decode(); return image }
  const [mascot, background] = await Promise.all([load(mascotSrc), load('/images/mascot/workout-poster-gym.jpg').catch(() => null)])
  const canvas = document.createElement('canvas')
  canvas.width = 1440; canvas.height = 1100
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Не удалось создать карточку')
  const style = getComputedStyle(document.documentElement)
  const text = '#f4f4f8', muted = '#b7bac8', accent = style.getPropertyValue('--accent-text').trim() || '#ff8a5b'
  ctx.fillStyle = '#101119'; ctx.fillRect(0, 0, 1440, 1100)
  if (background) {
    const scale = Math.max(1440 / background.width, 1100 / background.height)
    ctx.drawImage(background, (1440 - background.width * scale) / 2, (1100 - background.height * scale) / 2, background.width * scale, background.height * scale)
  }
  const shade = ctx.createLinearGradient(0, 0, 1440, 0)
  shade.addColorStop(0, '#0d1019e8'); shade.addColorStop(.65, '#0d101970'); shade.addColorStop(1, '#0d101930')
  ctx.fillStyle = shade; ctx.fillRect(0, 0, 1440, 1100)
  const write = (content: string, x: number, y: number, size: number, ink = text, weight = 500, italic = false) => {
    ctx.fillStyle = ink; ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px "Onest Variable", Onest, sans-serif`; ctx.fillText(content, x, y)
  }
  const wrap = (content: string, x: number, y: number, width: number, size: number, maxLines = 2) => {
    ctx.font = `500 ${size}px "Onest Variable", Onest, sans-serif`
    let line = '', row = 0
    for (const word of content.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word
      if (ctx.measureText(candidate).width > width && line) {
        if (row === maxLines - 1) { while (ctx.measureText(`${line}…`).width > width) line = line.slice(0, -1); write(`${line}…`, x, y + row * size * 1.4, size, muted); return }
        write(line, x, y + row * size * 1.4, size, muted); row++; line = word
      } else line = candidate
    }
    while (ctx.measureText(line).width > width) line = line.slice(0, -1)
    write(line, x, y + row * size * 1.4, size, muted)
  }
  const panel = (x: number, y: number, w: number, h: number, radius = 30) => {
    const fill = ctx.createLinearGradient(x, y, x + w, y + h)
    fill.addColorStop(0, '#ffffff12'); fill.addColorStop(1, '#ffffff04')
    ctx.beginPath(); ctx.roundRect(x, y, w, h, radius); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = '#ffffff18'; ctx.lineWidth = 1.5; ctx.stroke()
  }
  write('● NEXTLY', 76, 96, 30, accent, 750)
  ctx.textAlign = 'right'
  write(new Date(result.completedAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }), 1364, 96, 25, muted)
  ctx.textAlign = 'left'
  ctx.save(); ctx.shadowColor = '#00000099'; ctx.shadowBlur = 35; ctx.shadowOffsetY = 18
  ctx.drawImage(mascot, 785, 132, 680, 680); ctx.restore()
  write('Тренировка завершена', 76, 188, 25, muted)
  write('Ещё одна', 76, 296, 94, text, 750)
  ctx.save(); ctx.shadowColor = accent; ctx.shadowBlur = 14
  write('тренировка', 76, 405, 94, accent, 750, true); ctx.restore()
  write('позади.', 76, 514, 94, text, 750)
  wrap(result.title, 76, 580, 740, 28)
  panel(76, 685, 1288, 155)
  write(result.plannedSets == null ? 'Твоя тренировка' : 'Выполнено подходов', 108, 737, 29, text, 650)
  ctx.textAlign = 'right'
  write(result.plannedSets == null ? `${result.exercises.length} упр.` : `${result.sets} / ${result.plannedSets}`, 1330, 737, 37, text, 750)
  ctx.textAlign = 'left'
  const bars = Math.min(12, Math.max(1, result.plannedSets ?? result.exercises.length))
  const filled = result.plannedSets == null ? bars : Math.round(result.sets / Math.max(1, result.plannedSets) * bars)
  const gap = 14, width = (1220 - gap * (bars - 1)) / bars
  for (let i = 0; i < bars; i++) {
    ctx.save(); ctx.beginPath(); ctx.roundRect(110 + i * (width + gap), 778, width, 18, 9)
    ctx.fillStyle = i < filled ? accent : '#ffffff10'
    if (i < filled) { ctx.shadowColor = accent; ctx.shadowBlur = 18 }
    ctx.fill(); ctx.restore()
  }
  workoutMetrics(result).forEach((metric, i) => {
    const x = 76 + i * 436
    panel(x, 872, 416, 130, 28)
    write(metric.value, x + 28, 932, 48, text, 700)
    write(metric.label, x + 28, 975, 24, muted)
  })
  write('Сильнее с каждой тренировкой.', 76, 1060, 25, muted)
  if (result.xp > 0) { ctx.textAlign = 'right'; write(`+${result.xp} XP`, 1364, 1060, 28, accent, 650) }
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Не удалось сохранить карточку')), 'image/png'))
  return new File([blob], `nextly-workout-${result.completedAt.slice(0, 10)}.png`, { type: 'image/png' })
}
export function downloadWorkoutCard(file: File) {
  const url = URL.createObjectURL(file), link = document.createElement('a')
  link.href = url; link.download = file.name; document.body.append(link); link.click(); link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Historical logs do not preserve the old plan, so never invent a completion percentage or XP. */
export function resultFromHistory(log: { title: string; started_at: string; completed_at: string | null }, sets: {
  name: string; reps: number | null; duration_seconds: number | null; weight_kg: number
}[]): WorkoutResult {
  const grouped = new Map<string, WorkoutResult['exercises'][number]>()
  for (const set of sets) {
    const exercise = grouped.get(set.name) ?? { name: set.name, sets: 0, plannedSets: 0, reps: 0, seconds: 0, maxWeight: 0 }
    exercise.sets++; exercise.plannedSets++
    exercise.reps += set.duration_seconds == null ? set.reps ?? 0 : 0
    exercise.seconds += set.duration_seconds ?? 0
    exercise.maxWeight = Math.max(exercise.maxWeight, set.duration_seconds == null ? set.weight_kg : 0)
    grouped.set(set.name, exercise)
  }
  return { title: log.title, completedAt: log.completed_at ?? log.started_at,
    minutes: Math.max(1, Math.round((Date.parse(log.completed_at ?? log.started_at) - Date.parse(log.started_at)) / 60000)),
    sets: sets.length, plannedSets: null, xp: 0,
    tonnage: sets.reduce((n, set) => n + (set.duration_seconds == null ? (set.reps ?? 0) * set.weight_kg : 0), 0),
    exercises: [...grouped.values()] }
}
