import type { ReactNode } from 'react'
import { Chevron } from './ui'
import { scheduleLabel, type Program } from './types'
import { plural } from './plural'
import { getExerciseGuideImage } from './KettlebellExercise'
import { trainingGoalPhoto } from './trainingGoals'
import type { ProfileData } from './profile'
import './programCatalogPoster.css'

type GroupKey = 'module' | 'beginner' | 'intermediate' | 'advanced' | 'other'
export const isProgramModule = (p: Program) => p.name.startsWith('Модуль ·') || p.days_per_week === 1
export function programFrequency(p: Program) {
  if (isProgramModule(p) && !p.is_personal) return 'Отдельная тренировка'
  const n = p.days_per_week
  return n>0 ? `${n} ${plural(n,'тренировка','тренировки','тренировок')} в неделю` : 'Свободный график'
}
const guide = (file:string) => '/images/workout-guide/'+file
const groupPhoto = (key:GroupKey, sex:ProfileData['sex']) => ({
  beginner: '/images/training-goals/profile-maintenance-'+sex+'.jpg',
  intermediate: trainingGoalPhoto('gain_muscle',sex),
  advanced: guide('barbell_deadlift.webp'),
  module: '/images/training-goals/profile-mass_gain-'+sex+'.jpg',
  other: '/images/mascot/workout-poster-gym.jpg',
})[key]
export function programPhoto(p:Program, sex:ProfileData['sex']='male') {
  if(p.is_personal && p.training_context?.request?.goal) return trainingGoalPhoto(p.training_context.request.goal,sex)
  // Curated single-frame covers for the existing catalogue (not new exercise media).
  const named:Record<string,string>={
    'Full Body для новичков':guide('barbell_squat.webp'),
    'Тяни-Толкай-Ноги (PPL)':guide('barbell_row.webp'),
    'Домашняя тренировка (без инвентаря)':guide('pushup_floor.webp'),
    'Дом · без оборудования':guide('plank.webp'),
    'Турник · первые подтягивания':guide('pullup.webp'),
    'Тренажёрный зал · всё тело':guide('legpress.webp'),
    'Верх / низ · 4 дня':guide('incline_barbell_press.webp'),
    'Модуль · Ягодицы':guide('glute_bridge_barbell.webp'),
    'Модуль · Ноги':guide('legpress.webp'),
    'Модуль · Плечи':guide('lateral_raise.webp'),
    'Модуль · Бицепс и трицепс':guide('hammer_curl.webp'),
    'Модуль · Акцент на бицепс':guide('barbell_curl.webp'),
    'Модуль · Акцент на трицепс':guide('french_press.webp'),
  }
  const kb:Record<string,string>={
    'Гиря · всё тело':'base','Гиря · разминка':'warmup','Гиря · круговая для начинающих':'circuit',
    'Гиря · интервальная круговая':'interval','Гиря · завершение тренировки':'finish',
    'Гиря · хват и кисти':'grip','Гиря · динамика и техника':'dynamic',
  }
  if(!p.is_personal&&named[p.name])return named[p.name]
  if(!p.is_personal&&kb[p.name])return '/images/program-posters/kettlebell-'+kb[p.name]+'.webp'
  // Use a representative real exercise from the actual list for any new programme.
  const exercises=p.days.flatMap(day=>day.exercises)
  const first=exercises.find(e=>getExerciseGuideImage(e.name))
  if(first)return getExerciseGuideImage(first.name)!
  return groupPhoto(isProgramModule(p)?'module':p.level==='beginner'||p.level==='intermediate'||p.level==='advanced'?p.level:'other',sex)
}
export function matchesProgram(p:Program,label:string,query:string){
  const normalize=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е').trim()
  const haystack=normalize([label,p.name,p.goal].join(' '))
  return normalize(query).split(/\s+/).every(word=>haystack.includes(word))
}
export function PosterPhoto({src}:{src:string}) {
  return <img className="program-poster-photo" aria-hidden="true" alt="" src={src} loading="lazy" onError={e=>{e.currentTarget.style.visibility='hidden'}}/>
}
export function ProgramGroupPoster({group,title,count,sex,open,children}:{group:GroupKey;title:string;count:number;sex:ProfileData['sex'];open?:boolean;children:ReactNode}){
  const subtitle={beginner:'Базовые движения и первые занятия',intermediate:'Сплиты, техника и новый уровень',advanced:'Для тех, кто уже тренируется',module:'Дополнение к основному плану',other:'Другие форматы'}[group]
  return <details className="program-level-group catalog-level" open={open}>
    <summary className="catalog-level-hero">
      <PosterPhoto src={groupPhoto(group,sex)}/>
      <div className="catalog-level-title"><strong>{title}</strong><small>{subtitle}</small></div>
      <span className="catalog-level-count"><b>{count}</b><small>{plural(count,'вариант','варианта','вариантов')}</small><Chevron/></span>
    </summary>
    <div className="program-level-content">{children}</div>
  </details>
}
export function ProgramCatalogCard({p,title,sex,selected,recommended,onOpen,onEdit}:{p:Program;title:string;sex:ProfileData['sex'];selected:boolean;recommended:boolean;onOpen:()=>void;onEdit?:()=>void}){
  return <article className={'catalog-program-card'+(selected?' is-selected':'')}>
    <div className="catalog-program-hero">
      <PosterPhoto src={programPhoto(p,sex)}/>
      <div className="catalog-program-copy">
        <div className="catalog-program-status">{selected?<span>✓ Выбрана</span>:recommended?<span>★ Подходит тебе</span>:p.is_personal?<span>Моя программа</span>:null}</div>
        <h3>{title}</h3>
        <span className="catalog-program-frequency">{programFrequency(p)}{p.is_personal&&p.schedule?` · ${scheduleLabel(p.schedule.kind)}`:''}</span>
      </div>
    </div>
    <div className="catalog-program-actions">
      <button className="catalog-program-open" onClick={onOpen}>{selected?'Открыть':p.is_personal?'Выбрать':'Посмотреть тренировки'} <span aria-hidden="true">→</span></button>
      {onEdit&&<button className="link" onClick={onEdit}>{p.goal==='nextly_adaptive_v1'?'Мои цели':'Изменить'}</button>}
    </div>
  </article>
}
