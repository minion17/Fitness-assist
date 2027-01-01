import {cleanup,fireEvent,render,screen,within,act} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import TrainingStarterHero from './TrainingStarterHero'

beforeEach(()=>sessionStorage.clear())
afterEach(()=>{cleanup();sessionStorage.clear();vi.restoreAllMocks()})
it('shows a single poster, permits manual selection with all three destinations and never switches while reading',()=>{
 const ready=vi.fn(),pro=vi.fn(),academy=vi.fn()
 render(<TrainingStarterHero onPrograms={ready} onPro={pro} onAcademy={academy}/>);const controls=screen.getByRole('group',{name:'Выбрать постер'})
 expect(document.querySelectorAll('.starter-hero')).toHaveLength(1)
 fireEvent.click(screen.getByRole('button',{name:'Программы'}));expect(ready).toHaveBeenCalledOnce()
 fireEvent.click(within(controls).getByRole('button',{name:'Персональная'}));expect(within(controls).getByRole('button',{name:'Персональная'}).getAttribute('aria-pressed')).toBe('true');expect(document.querySelectorAll('.starter-hero')).toHaveLength(1)
 fireEvent.click(screen.getByRole('button',{name:'Создать персональную программу'}));expect(pro).toHaveBeenCalledOnce()
 fireEvent.click(within(controls).getByRole('button',{name:'Академия'}));vi.useFakeTimers();try{act(()=>vi.advanceTimersByTime(60000));expect(within(controls).getByRole('button',{name:'Академия'}).getAttribute('aria-pressed')).toBe('true')}finally{vi.useRealTimers()}
 fireEvent.click(screen.getByRole('button',{name:'Как выбрать рабочий вес?'}));expect(academy).toHaveBeenCalledOnce()
})
it('rotates on a new entry and omits unavailable destinations without a blank poster',()=>{
 const callbacks={onPrograms:vi.fn(),onPro:vi.fn(),onAcademy:vi.fn()};const first=render(<TrainingStarterHero {...callbacks}/>);expect(screen.getByRole('button',{name:'Программы'})).toBeTruthy();first.unmount()
 const second=render(<TrainingStarterHero {...callbacks}/>);expect(screen.getByRole('button',{name:'Создать персональную программу'})).toBeTruthy();second.unmount()
 const third=render(<TrainingStarterHero {...callbacks}/>);expect(screen.getByRole('button',{name:'Как выбрать рабочий вес?'})).toBeTruthy();third.unmount()
 render(<TrainingStarterHero onPrograms={callbacks.onPrograms}/>);expect(screen.getByRole('button',{name:'Программы'})).toBeTruthy();expect(screen.queryByRole('group',{name:'Выбрать постер'})).toBeNull()
})
