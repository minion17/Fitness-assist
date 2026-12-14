import { expect, test } from 'vitest'
import { applyWanted, parseQuery, unitsFor, roundFood } from './units'

const p = (extra = {}) => ({ id: 1, name: 'Банан', brand: null, category: null, kcal: 96, protein_g: 1.5, fat_g: 0.2, carbs_g: 21, ...extra })

test('half: «полбанана», «пол банана», «полстакана молока»; real words stay words', () => {
  expect(parseQuery('полбанана')).toEqual({ text: 'банана', wanted: { qty: 0.5, unit: null } })
  expect(parseQuery('пол-яблока')).toEqual({ text: 'яблока', wanted: { qty: 0.5, unit: null } })
  expect(parseQuery('полстакана молока')).toEqual({ text: 'молока', wanted: { qty: 0.5, unit: 'стакана' } })
  expect(parseQuery('полкило гречки')).toEqual({ text: 'гречки', wanted: { qty: 0.5, unit: 'кило' } })
  for (const w of ['полента', 'полезный завтрак', 'полуфабрикат', 'полба']) expect(parseQuery(w).wanted).toBeNull()
  expect(parseQuery('банан 2')).toEqual({ text: 'банан', wanted: { qty: 2, unit: null } })
})

test('half a piece opens as 0,5 шт; half a kilo as 500 g', () => {
  expect(applyWanted(p({ piece_g: 120, piece_name: 'шт' }), { qty: 0.5, unit: null })).toMatchObject({ qty: 0.5, unit: { label: 'шт' } })
  expect(applyWanted(p(), { qty: 0.5, unit: 'кило' })).toMatchObject({ qty: 500, unit: { label: 'г' } })
})

test('millilitres require a known gram conversion, never a fallback to grams', () => {
 expect(applyWanted(p(), {qty:200,unit:'мл'})).toBeNull()
 expect(applyWanted(p(), {qty:1,unit:'л'})).toBeNull()
 expect(unitsFor(p()).map(u=>u.label)).toEqual(['г'])
 expect(applyWanted(p({ml_g:1.03}), {qty:200,unit:'мл'})).toEqual({qty:200,unit:{label:'мл',g:1.03}})
})

test('non-finite and negative metadata never produce a selectable unit', () => {
 expect(unitsFor(p({ml_g:Infinity,piece_g:-4,portion_g:NaN,tbsp_g:Infinity}))).toEqual([{label:'г',g:1}])
})

test('half-up portions agree with the diary despite binary floating point',()=>{
 expect(roundFood(5.1*150/100,1)).toBe(7.7)
 expect(roundFood(9.1*150/100,1)).toBe(13.7)
 expect(roundFood(.3*150/100,1)).toBe(.5)
 expect(roundFood(60.5)).toBe(61)
 expect(roundFood(.4499999,1)).toBe(.4)
})
