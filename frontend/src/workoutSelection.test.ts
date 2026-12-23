import { expect, test } from 'vitest'
import { availableExercise, exercisePrescription, matchesExercise, pickWorkout, workoutCandidates } from './workoutSelection'
import type { LibExercise } from './Library'
import type { ProfileData } from './profile'
const profile = { equipment: ['bodyweight', 'barbell'], experience: 'beginner', session_minutes: 45, goal: 'maintenance' } as ProfileData
const ex = (id: number, primary: string[], extra: Partial<LibExercise> = {}): LibExercise => ({ id, name: `Упражнение ${id}`, primary, secondary: [], equipment: [], difficulty: 'beginner', description: null, is_bodyweight: true, images: [], category: 'strength', mechanic: 'compound', ...extra })
test('equipment is required in full; barbell does not imply a bench, unknown gear is excluded', () => {
  expect(availableExercise(ex(1, ['chest'], { equipment: ['Штанга', 'Скамья'] }), profile.equipment!)).toBe(false)
  expect(availableExercise(ex(1, ['chest'], { equipment: ['Другое оборудование'] }), ['bodyweight'])).toBe(false)
  expect(availableExercise(ex(1, ['chest'], { equipment: ['Гиря'] }), ['kettlebell'])).toBe(true)
  expect(availableExercise(ex(2, ['quadriceps'], { name: 'Жим ногами в тренажёре', equipment: ['Тренажёр'] }), ['cable_machine'])).toBe(false)
  expect(availableExercise(ex(3, ['triceps'], { name: 'Разгибание рук на блоке', equipment: ['Тренажёр'] }), ['cable_machine'])).toBe(true)
  expect(availableExercise(ex(1, ['chest'], { equipment: [], is_bodyweight: false, name: 'Становая тяга с трэп-грифом' }), ['bodyweight'])).toBe(false)
})
test('search supports ё, word order, partial input and known synonyms', () => {
  expect(matchesExercise(ex(1, [], { name: 'Жим гантелей лёжа' }), 'ЛЕЖ ГАНТ')).toBe(true)
  expect(matchesExercise(ex(2, [], { name: 'Армейский жим' }), 'над голов')).toBe(true)
  expect(matchesExercise(ex(3, [], { aliases: ['кубковый присед'] }), 'кубков')).toBe(true)
})
test('selection covers three groups before repeating, never invents IDs, respects time and equipment', () => {
  const catalog = [ex(42, ['shoulders']), ex(87, ['biceps']), ex(91, ['triceps']), ex(102, ['shoulders']), ex(190, ['biceps'], { equipment: ['Тренажёр'] })]
  expect(pickWorkout(catalog, ['shoulders', 'biceps', 'triceps'], profile).map(e => e.id).slice(0, 3)).toEqual([42, 87, 91])
  expect(pickWorkout(catalog, ['shoulders', 'biceps', 'triceps'], { ...profile, session_minutes: 15 })).toHaveLength(1)
  expect(workoutCandidates(catalog, 'biceps', profile).map(e => e.id)).toEqual([87])
  expect(pickWorkout(catalog, ['calves'], profile)).toEqual([])
})
test('timed tasks are saved as time, not repetitions', () => {
  expect(exercisePrescription(ex(1, [], { name: 'Планка' }), profile)).toMatchObject({ reps: '20-30', unit: 'seconds' })
  expect(exercisePrescription(ex(2, [], { name: 'Жим' }), profile).unit).toBe('reps')
})
test('unknown beginner capacity and incomplete equipment do not become a recommendation',()=>{
  const wall = ex(1,['chest'],{name:'Отжимания от стены',equipment:['Собственный вес']})
  const floor = ex(2,['chest'],{name:'Отжимания от пола',equipment:['Собственный вес']})
  const pull = ex(3,['lats'],{name:'Подтягивания прямым хватом',equipment:['Турник']})
  expect(workoutCandidates([floor,wall],'chest',profile).map(e=>e.id)).toEqual([1])
  expect(workoutCandidates([pull],'lats',{...profile,equipment:['pullup_bar']})).toEqual([])
  expect(availableExercise(ex(4,[],{name:'Подтягивания на брусьях',equipment:['Брусья']}),['pullup_bar'])).toBe(false)
  expect(availableExercise(ex(5,[],{name:'Жим штанги лежа',equipment:['Штанга','Скамья']}),['barbell','bench'])).toBe(false)
  expect(exercisePrescription(wall,profile).sets).toBe(2)
})

test('declared advanced experience still is not proof of strict calisthenics capacity',()=>{
  const skilled={...profile,experience:'advanced'} as ProfileData
  const row=ex(1,['chest'],{name:'Отжимания от пола',equipment:['Собственный вес']})
  const wall=ex(2,['chest'],{name:'Отжимания от стены',equipment:['Собственный вес']})
  expect(workoutCandidates([row,wall],'chest',skilled).map(x=>x.id)).toEqual([2])
  expect(exercisePrescription(row,{...skilled,pushups:'10_20'}).reps).toBe('4-8')
})
