/// <reference types="node" />
import { existsSync } from 'node:fs'
import { expect, test } from 'vitest'
import exerciseCatalog from '../../content/exercises/exercises.json'
import translatedCatalog from '../../content/exercises/translated_exercises.json'
import { exerciseMotion, getExerciseGuideImage, hasExerciseGuide } from './KettlebellExercise'

test('каждое упражнение из обоих каталогов имеет локальную иллюстрацию и карточку техники', () => {
  const missing = [...exerciseCatalog, ...translatedCatalog].filter(({ name }) => {
    if (name === "Отжимания от стены") return !hasExerciseGuide(name) // explicit text-only guide, reference image pending
    const src = getExerciseGuideImage(name)
    return (!hasExerciseGuide(name) || !src || (!src.startsWith('/api/') && !existsSync(`public${src}`)))
  }).map(({ name }) => name)
  expect(missing).toEqual([])
  expect(getExerciseGuideImage('Своё упражнение без иллюстрации')).toBeNull()
})

test('thumbnail paths preserve explicit image formats', () => {
  expect(getExerciseGuideImage('Румынская тяга')).toBe('/images/workout-guide/barbell_rdl_2.webp')
  expect(getExerciseGuideImage('Жим штанги лежа')).toBe('/images/workout-guide/barbell_bench.webp')
  expect(getExerciseGuideImage('Махи гирей двумя руками')).toBe('/images/workout-guide/kb_twohand_swing_2.webp')
})

test("новое упражнение без подтверждённого фото не выдаёт чужое изображение", () => { expect(hasExerciseGuide("Отжимания от стены")).toBe(true); expect(getExerciseGuideImage("Отжимания от стены")).toBeNull() })

test('every picture of every movement is in the build, and nearly all exercises move', () => {
  const all = exerciseCatalog.map(({ name }) => ({ name, frames: exerciseMotion(name).frames }))
  expect(all.flatMap((e) => e.frames).filter((f) => !f.startsWith('/api/') && !existsSync(`public${f}`))).toEqual([])
  const still = all.filter((e) => new Set(e.frames).size < 2).map((e) => e.name)
  expect(still).toEqual(['Планка', 'Махи гирей со сменой рук', 'Удержание гири одной рукой у бедра', 'Отжимания от стены']) // two holds, and two waiting for pictures
})
