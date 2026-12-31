/// <reference types="node" />
import { existsSync, readdirSync } from 'node:fs'
import { expect, test } from 'vitest'
import exerciseCatalog from '../../content/exercises/exercises.json'
import translatedCatalog from '../../content/exercises/translated_exercises.json'
import { libraryPhotos } from './exerciseCards'
import { exerciseMotion, getExerciseGuideImage, hasExerciseGuide } from './KettlebellExercise'

const expectedTextOnly = [
  'NEXTLY_OutdoorWalking', 'NEXTLY_OutdoorRunning', 'NEXTLY_PoolSwimming',
  'NEXTLY_EasyMarch', 'NEXTLY_ThoracicOpenBook', 'NEXTLY_AnkleKneeWall',
  'NEXTLY_HipSwitch9090', 'NEXTLY_StandingChestOpen', 'NEXTLY_StandingHipHingeMobility',
]
const textOnly = exerciseCatalog.filter(e => 'source_id' in e && expectedTextOnly.includes(e.source_id ?? ''))
const textOnlyNames = textOnly.map(e => e.name)

test('только девять новых карточек временно используют собственную текстовую инструкцию без чужого фото', () => {
  expect(textOnly.map(e => e.source_id)).toEqual(expectedTextOnly)
  for (const e of textOnly) {
    expect(['cardio','stretching']).toContain(e.category)
    expect((e.description ?? "").trim().length).toBeGreaterThan(80)
    expect(e.images).toEqual([])
    expect(hasExerciseGuide(e.name)).toBe(true)
    expect(getExerciseGuideImage(e.name)).toBeNull()
    expect(exerciseMotion(e.name).frames).toEqual([])
  }
})

test('каждое упражнение из обоих каталогов имеет локальную иллюстрацию и карточку техники', () => {
  const missing = [...exerciseCatalog, ...translatedCatalog].filter(({ name }) => {
    if (name === "Отжимания от стены" || textOnlyNames.includes(name)) return !hasExerciseGuide(name) // explicit text-only guide, reference image pending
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
  expect(still).toEqual(['Планка', 'Махи гирей со сменой рук', 'Удержание гири одной рукой у бедра', 'Отжимания от стены', ...textOnlyNames]) // two holds, and two waiting for pictures
})

test('the list of library cards and the files in the build are the same, and every card belongs to an exercise', () => {
  const ids = [...new Set([...exerciseCatalog, ...translatedCatalog].flatMap((e) => ('source_id' in e && e.source_id) || []))]
  const listed = ids.flatMap(libraryPhotos).filter((f) => !f.startsWith('/api/')).map((f) => f.split('/').pop()!)
  expect(listed.sort()).toEqual(readdirSync('public/images/workout-guide/cards').sort())
})
