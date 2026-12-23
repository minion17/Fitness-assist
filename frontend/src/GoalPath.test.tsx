import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { GoalPath } from './App'
import type { ProfileData } from './profile'
afterEach(cleanup)
const profile:ProfileData={sex:'male',birth_year:1995,height_cm:180,weight_kg:85,activity:'moderate',goal:'mass_gain',body_now:4,body_target:2,weight_goal_start_kg:80,target_weight_kg:90}
test.each([[80,80,90,0],[80,85,90,50],[80,90,90,100],[80,93,90,100],[90,85,80,50],[90,93,80,0],[90,78,80,100]])('weight goal %s → %s → %s = %s%%',(start,now,target,expected)=>{
 render(<GoalPath data={{...profile,weight_goal_start_kg:start,weight_kg:now,target_weight_kg:target}} weights={[62,70]}/>)
 expect(screen.getByRole('progressbar',{name:'Путь к цели по весу'}).getAttribute('aria-valuenow')).toBe(String(expected))
 expect(screen.getByText(`${expected}%`)).toBeTruthy()
 expect(document.querySelectorAll('.goal-figure-crop')).toHaveLength(2)
})
test('equal starting and target weight is maintenance, not fictitious 100% progress',()=>{
 render(<GoalPath data={{...profile,weight_goal_start_kg:80,target_weight_kg:80,weight_kg:82}} weights={[]}/>)
 expect(screen.getByText('Отклонение 2 кг')).toBeTruthy()
 expect(screen.queryByRole('progressbar')).toBeNull()
})
