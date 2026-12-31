import { useBack } from './back'
import { Icon } from './icons'
import { Chevron } from './ui'
import { scheduleLabel, type Program } from './types'
import { plural } from './plural'
import { trainingGoalPhoto } from './trainingGoals'
import type { ProfileData } from './profile'
import './programCatalogPoster.css'

export type GroupKey = 'module' | 'beginner' | 'intermediate' | 'advanced' | 'other'
export const isProgramModule = (p: Program) => p.name.startsWith('Модуль ·') || p.days_per_week === 1
export function programFrequency(p: Program) {
  if (isProgramModule(p) && !p.is_personal) return 'Отдельная тренировка'
  const n = p.days_per_week
  return n>0 ? `${n} ${plural(n,'тренировка','тренировки','тренировок')} в неделю` : 'Свободный график'
}
const guide = (file:string) => '/images/workout-guide/'+file
export function programPhoto(p:Program, sex:ProfileData['sex']='male') {
  if(p.is_personal && p.training_context?.request?.goal) return trainingGoalPhoto(p.training_context.request.goal,sex)
  const name=p.name.toLocaleLowerCase('ru')
  const cover=(key:string)=>'/images/program-posters/landscape-v2/'+key+'.webp'
  if (/хват|кист/.test(name)) return cover('grip')
  if (/гир/.test(name)) return cover('kettlebell')
  if (/турник|подтяг/.test(name)) return cover('pull')
  if (/дом|без оборуд|без инвентар|своим тел/.test(name)) return cover('bodyweight')
  return cover('strength')
}
export function matchesProgram(p:Program,label:string,query:string){
  const normalize=(s:string)=>s.toLocaleLowerCase('ru-RU').replaceAll('ё','е').trim()
  const haystack=normalize([label,p.name,p.goal].join(' '))
  return normalize(query).split(/\s+/).every(word=>haystack.includes(word))
}
export function PosterPhoto({src}:{src:string}) {
  return <img className="program-poster-photo" aria-hidden="true" alt="" src={src} loading="lazy" onError={e=>{e.currentTarget.style.visibility='hidden'}}/>
}
export const PROGRAM_GROUPS: {key:GroupKey;title:string}[] = [
  {key:'beginner',title:'Для новичков'},
  {key:'intermediate',title:'Средний уровень'},
  {key:'advanced',title:'Для опытных'},
  {key:'module',title:'Отдельные тренировки и модули'},
  {key:'other',title:'Другие программы'},
]
const GROUP_DETAILS: Record<GroupKey, {icon:'target'|'dumbbell'|'flame'|'sparkles'|'list';label:string;description:string;photo:string}> = {
  beginner:{icon:'target',label:'Первые шаги',description:'Освой движения и войди в ритм',photo:guide('barbell_squat.webp')},
  intermediate:{icon:'dumbbell',label:'Развивай базу',description:'Когда тренировки уже стали привычкой',photo:guide('incline_barbell_press.webp')},
  advanced:{icon:'flame',label:'Новый вызов',description:'Для тех, у кого есть опыт',photo:guide('barbell_deadlift.webp')},
  module:{icon:'sparkles',label:'Твой акцент',description:'Выбери, над чем поработать сегодня',photo:guide('hammer_curl_2.webp')},
  other:{icon:'list',label:'Найди свой формат',description:'Посмотри другие варианты тренировок',photo:'/images/mascot/workout-poster-gym.jpg'},
}
export function GroupMark({group}:{group:GroupKey}){
  return <span aria-hidden="true" className="catalog-group-mark catalog-group-icon"><Icon name={GROUP_DETAILS[group].icon} size={24}/></span>
}
export function ProgramGroupPoster({group,title,count,onOpen}:{group:GroupKey;title:string;count:number;onOpen:()=>void}){
  const detail=GROUP_DETAILS[group]
  return <button className="catalog-level-hero catalog-level" type="button" aria-label={title} onClick={onOpen}>
    <PosterPhoto src={detail.photo}/>
    <span className="catalog-level-title"><span className="catalog-level-eyebrow">{detail.label}</span><strong>{title}</strong><span className="catalog-level-description">{detail.description}</span></span>
    <span className="catalog-level-footer"><GroupMark group={group}/><span>{count} {plural(count,'программа','программы','программ')}</span><Chevron dir="right"/></span>
  </button>
}
export function CatalogBack({onBack}:{onBack:()=>void}){
  useBack(onBack)
  return <button className="link" type="button" onClick={onBack}>Назад</button>
}
export function ProgramCatalogCard({p,title,sex,selected,recommended,onOpen,onEdit}:{p:Program;title:string;sex:ProfileData['sex'];selected:boolean;recommended:boolean;onOpen:()=>void;onEdit?:()=>void}){
  return <article className={'catalog-program-card'+(selected?' is-selected':'')}>
    <button type="button" className="catalog-program-hero" onClick={onOpen} aria-label={title}>
      <PosterPhoto src={programPhoto(p,sex)}/>
      <span className="catalog-program-copy">
        <span className="catalog-program-status">{selected?<span>✓ Выбрана</span>:recommended?<span>★ Подходит тебе</span>:p.is_personal?<span>Моя программа</span>:null}</span>
        <strong className="catalog-program-name">{title}</strong>
        <span className="catalog-program-frequency">{programFrequency(p)}{p.is_personal&&p.schedule?` · ${scheduleLabel(p.schedule.kind)}`:''}</span>
        <span className="catalog-program-arrow" aria-hidden="true">Открыть <Chevron dir="right"/></span>
      </span>
    </button>
    {onEdit&&<div className="catalog-program-actions"><button className="link" onClick={onEdit}>{p.goal==='nextly_adaptive_v1'?'Мои цели':'Изменить'}</button></div>}
  </article>
}
