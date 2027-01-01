import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { GuideScene, hasGuideScene, GuideDiscovery, GuideFigure } from './AcademyGuideVisuals'

afterEach(cleanup)

it.each([
 ['nutrition','energy','NEX собирает простую еду','nutrition-control.webp'],
 ['nutrition','label','NEX и кухонные весы','nutrition-label.webp'],
 ['training','function','NEX рядом с человеческим скафандром','training-capacity.webp'],
 ['training','progress','NEX сравнивает две гантели','training-progress.webp'],
 ['recovery','cycle','NEX закрывает ноутбук','recovery-energy.webp'],
 ['recovery','return','NEX держит стакан воды','recovery-return.webp'],
])('renders a distinct accessible original photographic poster for %s / %s',(course,section,label,assetName)=>{
 const {container}=render(<GuideScene course={course} section={section}/>)
 expect(hasGuideScene(course,section)).toBe(true)
 const poster=screen.getByRole('img',{name:new RegExp(label)})
 const filename=assetName??course+'-'+section+'.webp'
 expect(poster.getAttribute('src')).toBe('/images/academy/'+filename)
 expect(poster.getAttribute('width')).toBe('1024')
 expect(poster.getAttribute('height')).toBe('512')
 expect(poster.getAttribute('loading')).toBe('lazy')
 expect(container.querySelectorAll('img')).toHaveLength(1)
 expect(container.querySelector('figcaption')?.textContent?.length).toBeGreaterThan(20)
 expect(container.querySelector('svg')).toBeNull()
 const asset=readFileSync(new URL('../public/images/academy/'+filename,import.meta.url))
 expect(asset.subarray(0,4).toString()).toBe('RIFF')
 expect(asset.subarray(8,12).toString()).toBe('WEBP')
 expect(asset.length).toBeGreaterThan(30_000)
 expect(asset.length).toBeLessThan(150_000)
})

it('does not insert unrelated imagery for unillustrated sections',()=>{
 const {container}=render(<GuideScene course="nutrition" section="unknown"/>)
 expect(hasGuideScene('nutrition','unknown')).toBe(false)
 expect(container.firstChild).toBeNull()
})

it.each([
 ['adapt','Стимул','Восстановление','Повтор'],
 ['recoveryCycle','Нагрузка','Восстановление','Не таймер'],
])('reveals each consecutive step in %s',(kind,a,b,c)=>{
 const points=[a,b,c].map((title,i)=>({title,text:'Пояснение '+i}))
 render(<GuideDiscovery kind={kind} points={points} scope={kind} owner={null}/>)
 expect(screen.queryByRole('button',{name:b})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:a}))
 expect(screen.getByText('Пояснение 0')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:b}))
 fireEvent.click(screen.getByRole('button',{name:c}))
 expect(screen.getByText('Пояснение 0')).toBeTruthy()
 expect(screen.getByText('Пояснение 1')).toBeTruthy()
 expect(screen.getByText('Пояснение 2')).toBeTruthy()
 expect(screen.getByText('3 из 3')).toBeTruthy()
})
it.each(['energy','essentials','macros'])('lets learners inspect any of three points in %s',kind=>{
 const points=['Первый','Второй','Третий'].map((title,i)=>({title,text:'Пояснение '+i}))
 render(<GuideDiscovery kind={kind} points={points} scope={kind} owner={null}/>)
 fireEvent.click(screen.getByRole('button',{name:'Третий'}))
 expect(screen.getByText('Пояснение 2')).toBeTruthy()
 expect(screen.getByText('1 из 3')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Первый'}))
 expect(screen.getByText('Пояснение 0')).toBeTruthy()
 expect(screen.getByText('Пояснение 2')).toBeTruthy()
 expect(screen.getByText('2 из 3')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Третий'}))
 expect(screen.getByText('2 из 3')).toBeTruthy()
})
it('changes the qualitative balance chart without inventing a personal calorie goal',()=>{
 const {container}=render(<GuideFigure kind="balance" mode="gentle"/>)
 const bars=()=>[...container.querySelectorAll<HTMLElement>('.guide-balance-track i')].map(x=>x.style.height)
 expect(bars()).toEqual(['69%','69%'])
 fireEvent.click(screen.getByRole('button',{name:'Расход выше'}))
 expect(bars()).toEqual(['46%','83%'])
 expect(screen.getByText(/запасы энергии могут уменьшаться/)).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Поступление выше'}))
 expect(bars()).toEqual(['83%','46%'])
 expect(screen.getByText(/запасы энергии могут увеличиваться/)).toBeTruthy()
 expect(screen.queryByText(/ккал/)).toBeNull()
})
it('lets the reader try an example weekly calendar without forcing a training target',()=>{
 render(<GuideFigure kind="weekLab" mode="standard"/>)
 expect(screen.getByRole('button',{name:'Понедельник'}).getAttribute('aria-pressed')).toBe('true')
 expect(screen.getByRole('button',{name:'Четверг'}).getAttribute('aria-pressed')).toBe('true')
 fireEvent.click(screen.getByRole('button',{name:'Вторник'}))
 expect(screen.getByText(/дни подряд/)).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Вторник'}))
 fireEvent.click(screen.getByRole('button',{name:'Пятница'}))
 expect(screen.getByText(/есть день между занятиями/)).toBeTruthy()
})

it('renders distinct, collision-free vector emblems for all three body capabilities',()=>{
 const points=[{title:'Сила',text:'О силе'},{title:'Выносливость',text:'О выносливости'},{title:'Здоровье',text:'О здоровье'}]
 const {container}=render(<GuideDiscovery kind="trainingTypes" points={points} scope="art" owner={null}/>)
 for(const {title} of points)fireEvent.click(screen.getByRole('button',{name:title}))
 const emblems=[...container.querySelectorAll('.academy-emblem')]
 expect(emblems.map(x=>x.classList[1])).toEqual(['academy-emblem--weight','academy-emblem--move','academy-emblem--heart'])
 const ids=[...container.querySelectorAll('linearGradient[id]')].map(x=>x.id)
 expect(ids).toHaveLength(6)
 expect(new Set(ids).size).toBe(6)
 expect(container.querySelectorAll('.guide-discovery-detail:not([hidden])')).toHaveLength(3)
})
it('animates the qualitative beam in the direction of the selected balance',()=>{
 const {container}=render(<GuideFigure kind="balance" mode="standard"/>)
 const beam=container.querySelector<SVGGElement>('.guide-balance-beam-motion')!
 expect(beam.style.transform).toBe('rotate(0deg)')
 fireEvent.click(screen.getByRole('button',{name:'Поступление выше'}));expect(parseFloat(beam.style.transform.slice(7))).toBeLessThan(0)
 fireEvent.click(screen.getByRole('button',{name:'Расход выше'}));expect(parseFloat(beam.style.transform.slice(7))).toBeGreaterThan(0)
})
it('shows extra reps as exactly two additional bars, not a fictitious health score',()=>{
 const {container}=render(<GuideFigure kind="progressLab" mode="standard"/>)
 expect([...container.querySelectorAll('.guide-reps-track')].map(x=>x.querySelectorAll('.filled').length)).toEqual([8,10])
 fireEvent.click(screen.getByRole('button',{name:'Ощущение нагрузки'}))
 expect(container.querySelectorAll('.guide-effort-visual')).toHaveLength(2)
 expect(container.querySelectorAll('.guide-reps-track')).toHaveLength(0)
})
