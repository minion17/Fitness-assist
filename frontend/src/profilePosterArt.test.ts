import { expect,test } from 'vitest'
import { profileGoalPhoto, profileGoalDate, profileSchedule } from './profilePosterArt'
import type { Goal, ProfileData } from './profile'
test('every general goal has its own gender-specific image',()=>{
 const goals:Goal[]=['weight_loss','fat_loss','muscle_gain','mass_gain','maintenance']
 const images=goals.flatMap(goal=>[profileGoalPhoto(goal,'male'),profileGoalPhoto(goal,'female')])
 expect(new Set(images).size).toBe(10)
 expect(images.every(src=>src.startsWith('/images/training-goals/'))).toBe(true)
})
test('the poster only reports a schedule when one is specified',()=>{
 expect(profileSchedule({} as ProfileData)).toBe('')
 expect(profileSchedule({sessions_per_week:3,session_minutes:45} as ProfileData)).toBe('3 тренировки в неделю · 45 мин на занятие')
 expect(profileGoalDate('2027-03-23')).toBe('23.03.2027')
})
