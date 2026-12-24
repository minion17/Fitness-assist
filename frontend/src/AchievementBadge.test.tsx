import {readdirSync,statSync} from 'node:fs'
import {cleanup,render,fireEvent} from '@testing-library/react'
import {afterEach,expect,test} from 'vitest'
import AchievementBadge from './AchievementBadge'
afterEach(cleanup)
test('small badge uses thumbnail, large and failed source use original',()=>{const v=render(<AchievementBadge code="workouts_10" fallback="🏅"/>);expect(v.container.querySelector('source')?.getAttribute('srcset')).toBe('/images/achievements/thumb/workouts_10.webp');expect(v.container.querySelector('img')?.getAttribute('src')).toBe('/images/achievements/individual/workouts_10.png');fireEvent.error(v.container.querySelector('img')!);expect(v.container.querySelector('source')).toBeNull();v.rerender(<AchievementBadge code="streak_7" fallback="🏅" large/>);expect(v.container.querySelector('source')).toBeNull();expect(v.container.querySelector('img')?.getAttribute('src')).toBe('/images/achievements/individual/streak_7.png')})
test('each original keeps a much lighter thumbnail',()=>{for(const f of readdirSync('public/images/achievements/individual').filter(x=>x.endsWith('.png')))expect(statSync(`public/images/achievements/thumb/${f.replace('.png','.webp')}`).size).toBeLessThan(statSync(`public/images/achievements/individual/${f}`).size/3)})
