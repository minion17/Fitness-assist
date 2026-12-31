import { useEffect, useRef, useState } from 'react'
import { api, postJson } from './telegram'
import { useBack } from './back'
import { mascotImage, readMascotSkin } from './mascotSkins'
import type { EconomyState } from './Economy'
import './academy.css'
import {accountOwner} from './accountCache'
import {preferredMode,saveMode,getResume,saveResume,clearResume,restoreDraft,writeDraft,clearDraft,type Mode} from './academyResume'

type Option={id:string;text:string}
type Question={id:string;prompt:string;options:Option[];safety_critical:boolean}
type Outline={id:string;title:string;mastered:boolean;review_due:boolean}
type Course={id:string;title:string;short:string;description:string;badge:string;symbol:string;target:string;lessons:Outline[];mastered_count:number;badge_earned:boolean;exam_available:boolean;reward:number;completed_on:string|null}
type Due=Outline&{course_id:string;mode:Mode}
type State={enabled:true;version:string;review_status:string;courses:Course[];completed_count:number;all_badges:boolean;due:Due[]}
type Lesson={id:string;course_id:string;title:string;version:string;mode:Mode;scene:string;principle:string[];example:{prompt:string;answer:string};exercise?:{base:number;unit:string;label:string;max:number}|null;sources:string[];questions:Question[];review_questions:Question[]}
type Attempt={attempt_id:string;course_id:string;mode:Mode;version:string;questions:Question[]}
type Feedback={id:string;prompt:string;correct:boolean;correct_choice:string;explanation:string;safety_critical:boolean}
type Verdict={score:number;total:number;passed:boolean;feedback:Feedback[];state:State;awarded?:number;economy?:EconomyState;safety_passed?:boolean;course_id?:string}
type Page='catalog'|'course'|'lesson'|'practice'|'lesson-result'|'exam'|'exam-result'|'collection'
type Props={entryCourse?:string;entryLesson?:string;onBack:()=>void;onEconomyChanged:(wallet:EconomyState)=>void;onApply?:(target:string)=>void}

export function AcademyEntry({title='Академия NEX',detail='Пойми, как работает твоё тело',onClick,compact=false}:{title?:string;detail?:string;onClick:()=>void;compact?:boolean}) {
 return <button type="button" className={'academy-entry'+(compact?' compact':'')} onClick={onClick}>
   <span className="academy-entry-mark" aria-hidden="true"><BookIcon/></span>
   <span><strong>{title}</strong><small>{detail}</small></span><span className="academy-arrow" aria-hidden="true">↗</span>
 </button>
}
function BookIcon(){return <svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 8c-3-3-8-4-12-2v19c4-2 9-1 12 2 3-3 8-4 12-2V6c-4-2-9-1-12 2v19"/><path d="M8 11l4 1m-4 4 4 1m8-5 4-1m-4 6 4-1"/></svg>}
function CourseIcon({id}:{id:string}) {
 return <svg viewBox="0 0 38 38" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
 {id==='nutrition'?<><circle cx="19" cy="19" r="13"/><circle cx="19" cy="19" r="8"/><path d="M5 9v8m-2-4h4m25-4-2 9 2 3v7"/></>:id==='training'?<><path d="M9 10v18m20-18v18M5 15v8m28-8v8M9 19h20"/><rect x="5" y="12" width="7" height="14" rx="2"/><rect x="26" y="12" width="7" height="14" rx="2"/></>:<><path d="M28 27A13 13 0 0 1 11 10a13 13 0 1 0 17 17Z"/><path d="m27 6 1.5 4 4 .5-3 3 .6 4-3.1-2-3.4 2 .7-4-2.9-3 4-.5Z"/></>}
 </svg>
}
function Segments({course}:{course:Course}){return <div className="academy-segments" aria-label={course.mastered_count+' из '+course.lessons.length+' уроков'}>{course.lessons.map(l=><i key={l.id} data-done={l.mastered}/>)}</div>}
function Nex({pose='thinking'}:{pose?:'thinking'|'celebrate'|'encouraging'}) {return <img className="academy-nex" alt="" src={mascotImage(readMascotSkin(),pose)} draggable={false}/>}
function Example({lesson}:{lesson:Lesson}) {
 const [shown,setShown]=useState(false),[amount,setAmount]=useState(100)
 const ex=lesson.exercise
 return <section className="academy-example">
   <div className="academy-eyebrow">ПРАКТИЧЕСКИЙ ПРИМЕР</div>
   <h3>{lesson.example.prompt}</h3>
   {ex&&<div className="academy-calculator"><label htmlFor="academy-quantity">Учебная порция: <b>{amount} г</b></label><input id="academy-quantity" type="range" min={25} max={ex.max} step={25} value={amount} onChange={event=>setAmount(Number(event.target.value))}/><label className="academy-number-input">Или введи массу, г<input type="number" min={25} max={ex.max} value={amount} onChange={event=>{const n=Number(event.target.value);if(Number.isFinite(n))setAmount(Math.max(25,Math.min(ex.max,n)))}}/></label><output aria-live="polite">{Number((ex.base*amount/100).toFixed(2)).toLocaleString('ru-RU')} {ex.unit}</output><small>{ex.label} · значения условные</small></div>}
   <button className="academy-subtle" type="button" onClick={()=>setShown(v=>!v)} aria-expanded={shown}>{shown?'Скрыть объяснение':'Показать объяснение'} <span aria-hidden="true">{shown?'−':'+'}</span></button>
   {shown&&<p className="academy-explanation">{lesson.example.answer}</p>}
 </section>
}
function Quiz({questions,answers,setAnswers}:{questions:Question[];answers:Record<string,string>;setAnswers:(a:Record<string,string>)=>void}) {
 return <div className="academy-quiz">{questions.map((q,i)=><fieldset className="academy-question" key={q.id}>
    <legend><span className="academy-question-number">{String(i+1).padStart(2,'0')}</span>{q.prompt}</legend>
    {q.options.map(o=><label key={o.id} className={'academy-option'+(answers[q.id]===o.id?' chosen':'')}><input type="radio" name={q.id} value={o.id} checked={answers[q.id]===o.id} onChange={()=>setAnswers({...answers,[q.id]:o.id})}/><span className="academy-choice" aria-hidden="true">{answers[q.id]===o.id?'✓':''}</span><span>{o.text}</span></label>)}
   </fieldset>)}</div>
}
function FeedbackList({feedback}:{feedback:Feedback[]}) {return <section className="academy-feedback" aria-label="Разбор ответов">{feedback.map(f=><div key={f.id}>
  <span className="academy-feedback-status">{f.correct?'✓ Верно':'↺ Нужно повторить'}</span><h3>{f.prompt}</h3>{!f.correct&&<p><b>Правильно:</b> {f.correct_choice}</p>}<p>{f.explanation}</p>
 </div>)}</section>}
function msg(e:unknown){return e instanceof Error?e.message:'Не удалось связаться с сервером.'}
function dateLabel(value:string|null){if(!value)return '';const [y,m,d]=value.split('-');return d&&m&&y?d+'.'+m+'.'+y.slice(-2):value}

export default function Academy(props:Props){
 const {entryCourse,entryLesson,onBack,onEconomyChanged,onApply}=props
 const [owner]=useState(accountOwner)
 const mounted=useRef(true)
 const current=()=>mounted.current&&accountOwner()===owner
 const [state,setState]=useState<State|null>(null),[page,setPage]=useState<Page>(entryCourse?'course':'catalog'),[courseId,setCourseId]=useState(entryCourse??''),[mode,setMode]=useState<Mode>(()=>preferredMode(entryCourse??'',owner))
 const [lesson,setLesson]=useState<Lesson|null>(null),[attempt,setAttempt]=useState<Attempt|null>(null),[answers,setAnswers]=useState<Record<string,string>>({}),[verdict,setVerdict]=useState<Verdict|null>(null),[review,setReview]=useState(false)
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loadKey,reload]=useState(0)
 const frame=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement|null>(null),origin=useRef<Document['activeElement']>(null)
 const course=state?.courses.find(c=>c.id===courseId)
 const loadLesson=async(id:string,isReview=false,selected:Mode=mode,resumePractice=false)=>{
  if(!current())return
  setBusy(true);setError('');setAnswers({});setVerdict(null)
  try {
   const l=await api<Lesson>('/api/academy/lessons/'+encodeURIComponent(id)+'?mode='+selected)
   if(!current())return
   if(!l)throw Error('Для урока нужно подключение к серверу')
   const sc={kind:isReview?'review' as const:'practice' as const,version:l.version,courseId:l.course_id,mode:l.mode,id:l.id}
   const practice=isReview||resumePractice
   if(!isReview)saveResume(owner,{version:l.version,courseId:l.course_id,mode:l.mode,kind:practice?'practice':'lesson',id:l.id})
   setLesson(l);setMode(l.mode);setCourseId(l.course_id);setReview(isReview)
   setAnswers(practice?restoreDraft(owner,sc,isReview?l.review_questions:l.questions):{})
   setPage(practice?'practice':'lesson')
  }catch(e){if(current())setError(msg(e))}finally{if(current())setBusy(false)}
 }
 useEffect(()=>{
  let alive=true;setBusy(true);setError('')
  api<State>('/api/academy').then(s=>{
   if(!alive||!current())return
   if(!s)throw Error('Нет связи с Академией')
   setState(s)
   if(entryCourse&&!s.courses.some(c=>c.id===entryCourse)){setCourseId('');setPage('catalog')}
   if(entryLesson){const target=s.courses.find(c=>c.lessons.some(l=>l.id===entryLesson));if(target)void loadLesson(entryLesson,false,preferredMode(target.id,owner))}
  }).catch(e=>{if(alive&&current())setError(msg(e))}).finally(()=>{if(alive&&current())setBusy(false)})
  return()=>{alive=false}
 },[loadKey,entryCourse,entryLesson])
 useEffect(()=>{
  mounted.current=true
  const retired=()=>{if(accountOwner()!==owner)onBack()}
  window.addEventListener('nextly-account-retired',retired)
  origin.current=document.activeElement
  const old=document.body.style.overflow;document.body.style.overflow='hidden'
  return()=>{mounted.current=false;window.removeEventListener('nextly-account-retired',retired);document.body.style.overflow=old;if(origin.current instanceof HTMLElement)origin.current.focus()}
 },[])
 useEffect(()=>{frame.current?.scrollTo?.(0,0);heading.current?.focus({preventScroll:true})},[page,courseId])
 const changePage=(p:Page)=>{setError('');setPage(p)}
 const back=()=>{
  if(page==='catalog')onBack()
  else if(page==='course'||page==='collection')changePage('catalog')
  else if(page==='lesson'||page==='exam'||page==='exam-result')changePage('course')
  else if(page==='practice'||page==='lesson-result')changePage(review?'catalog':'lesson')
 }
 useBack(back)
 const chooseCourse=(id:string)=>{setCourseId(id);setMode(preferredMode(id,owner));changePage('course')}
 const chooseMode=(value:Mode)=>{saveMode(value,owner);setMode(value)}
 const beginExam=async(target=course,selected:Mode=mode)=>{
  if(!target?.exam_available||!current())return
  setBusy(true);setError('');setAnswers({});setVerdict(null)
  try{
   const x=await api<Attempt>('/api/academy/exams/start',postJson({course_id:target.id,mode:selected}))
   if(!current())return
   if(!x)throw Error('Не удалось начать экзамен')
   const sc={kind:'exam' as const,version:x.version,courseId:x.course_id,mode:x.mode,id:x.attempt_id}
   saveResume(owner,{...sc,kind:'exam'})
   setCourseId(x.course_id);setMode(x.mode);setAttempt(x);setAnswers(restoreDraft(owner,sc,x.questions));setPage('exam')
  }catch(e){if(current())setError(msg(e))}finally{if(current())setBusy(false)}
 }
 const startPractice=()=>{
  if(!lesson||!current())return
  const sc={kind:'practice' as const,version:lesson.version,courseId:lesson.course_id,mode:lesson.mode,id:lesson.id}
  saveResume(owner,{...sc,kind:'practice'})
  setAnswers(restoreDraft(owner,sc,lesson.questions));setVerdict(null);changePage('practice')
 }
 const draftScope=()=>page==='exam'&&attempt?{kind:'exam' as const,version:attempt.version,courseId:attempt.course_id,mode:attempt.mode,id:attempt.attempt_id}:lesson?{kind:review?'review' as const:'practice' as const,version:lesson.version,courseId:lesson.course_id,mode:lesson.mode,id:lesson.id}:null
 const selectAnswers=(values:Record<string,string>)=>{
  if(!current())return
  const scope=draftScope()
  const questions=page==='exam'?attempt?.questions:review?lesson?.review_questions:lesson?.questions
  if(scope&&questions)writeDraft(owner,scope,questions,values)
  setAnswers(values)
 }
 const submit=async(exam:boolean)=>{
  if(busy||!current())return
  const target=exam?attempt?.questions:review?lesson?.review_questions:lesson?.questions
  if(!target||target.some(q=>!answers[q.id]))return
  const url=exam?'/api/academy/exams/'+attempt!.attempt_id+'/submit':review?'/api/academy/reviews/'+lesson!.id+'/complete':'/api/academy/lessons/'+lesson!.id+'/practice'
  setBusy(true);setError('')
  try{
   const r=await api<Verdict>(url,postJson(exam?{answers}:{mode,answers}))
   if(!current())return
   if(!r)throw Error('Нет подтверждения от сервера. Попробуй снова.')
   const sc=draftScope();if(sc){clearDraft(owner,sc);if(r.passed&&!review)clearResume(owner,sc.version,sc.courseId,sc.id)}
   setState(r.state);setVerdict(r);if(r.economy)onEconomyChanged(r.economy);setPage(exam?'exam-result':'lesson-result')
  }catch(e){if(current())setError(msg(e))}finally{if(current())setBusy(false)}
 }
 const nextLesson=()=>{const next=course?.lessons.find(l=>!l.mastered);if(next)void loadLesson(next.id);else changePage('course')}
 const continueCourse=()=>{
  if(!state||!current())return
  const pointer=getResume(owner,state.version)
  const saved=state.courses.find(t=>t.id===pointer?.courseId&&!t.badge_earned)
  const c=saved??state.courses.find(t=>t.mastered_count>0&&!t.badge_earned)??state.courses.find(t=>!t.badge_earned)
  if(!c){changePage('collection');return}
  const selected=preferredMode(c.id,owner)
  const target=c.lessons.find(l=>l.id===pointer?.id&&!l.mastered)
  if(saved&&pointer?.courseId===c.id&&pointer.mode===selected){
   if(pointer.kind==='exam'&&c.exam_available){void beginExam(c,selected);return}
   if(target){void loadLesson(target.id,false,selected,pointer.kind==='practice');return}
  }
  const unfinished=c.lessons.find(l=>!l.mastered)
  if(unfinished)void loadLesson(unfinished.id,false,selected)
  else if(c.exam_available)void beginExam(c,selected)
  else chooseCourse(c.id)
 }
 const activeQuestions=page==='exam'?attempt?.questions:review?lesson?.review_questions:lesson?.questions
 const title=page==='catalog'?'Академия NEX':page==='collection'?'Коллекция знаний':page==='course'?course?.title??'Курс':page==='exam'?'Итоговый экзамен':page==='exam-result'?'Результат экзамена':page==='lesson-result'?'Разбор ответов':review?'Повторение':lesson?.title??'Урок'
 if(!current())return null
 return <section className="academy-overlay" role="dialog" aria-modal="true" aria-label="Академия NEX" ref={frame}>
  <div className="academy-shell">
   <header className="academy-top"><button className="academy-back" onClick={back} type="button" aria-label="Назад">‹ <span>Назад</span></button><span>NEXTLY / ACADEMY</span><button type="button" className="academy-close" aria-label="Выйти из Академии" onClick={onBack}>×</button></header>
   <h1 className="academy-sr-heading" tabIndex={-1} ref={heading}>{title}</h1>
   {!state&& <div className="academy-loading" role="status">{busy?'Открываем Академию…':'Академия пока недоступна'}</div>}
   {error&&<div className="academy-error" role="alert"><p>{error}</p>{!state?<button className="academy-primary" onClick={()=>reload(v=>v+1)}>Повторить загрузку</button>:page==='exam'?<button className="academy-subtle" onClick={()=>changePage('course')}>Вернуться к курсу</button>:null}</div>}
   {state&&page==='catalog'&&<>
    <div className="academy-hero"><div><span className="academy-eyebrow">ТВОЙ НАСТАВНИК</span><h2>Понимай<br/><em>своё тело.</em></h2><p>Знания, которые работают за пределами приложения.</p></div><Nex/></div>
    <div className="academy-overview"><div><span className="academy-eyebrow">КУРСЫ ОСВОЕНЫ</span><div className="academy-stat"><b>{state.completed_count}</b><span> / {state.courses.length}</span></div></div><button className="academy-badge-link" onClick={()=>changePage('collection')}><BookIcon/><span>Мои знаки</span> ↗</button></div>
    <button className="academy-primary" onClick={continueCourse}>{state.all_badges?'Моя коллекция':'Продолжить обучение'} <span aria-hidden="true">→</span></button>
    <h2 className="academy-section-title">Три направления</h2>
    <div className="academy-courses">{state.courses.map((c,i)=><button type="button" className="academy-course" onClick={()=>chooseCourse(c.id)} key={c.id}><div className="academy-course-icon"><CourseIcon id={c.id}/></div><div className="academy-course-copy"><small>{String(i+1).padStart(2,'0')} / {c.short}</small><strong>{c.title}</strong><p>{c.description}</p><Segments course={c}/></div><span className="academy-course-count">{c.mastered_count}/{c.lessons.length} <span aria-hidden="true">›</span></span></button>)}</div>
    {state.due.length>0&&<section className="academy-review-list"><h2>Освежить знания</h2><p>Без срока и штрафов · {state.due.length} доступно</p>{state.due.map(l=><button type="button" key={l.id} onClick={()=>loadLesson(l.id,true,l.mode)} disabled={busy}>{l.title} <span aria-hidden="true">›</span></button>)}</section>}
    <p className="academy-foot">Образовательный тестовый раздел. Материалы требуют экспертной проверки и не заменяют персональные рекомендации специалиста.</p>
   </>}
   {state&&course&&page==='course'&&<>
    <div className="academy-hero academy-course-hero"><div><span className="academy-eyebrow">БАЗОВЫЙ КУРС · БЕСПЛАТНО</span><h2>{course.title}</h2><p>{course.description}</p></div><Nex/></div>
    <div className="academy-progress"><span>{course.mastered_count} из {course.lessons.length} уроков</span><b>{course.badge_earned?'✓ Знак получен':'5 ◈ после экзамена'}</b><Segments course={course}/></div>
    {course.id==='nutrition'&&<div className="academy-mode"><span className="academy-eyebrow">ВАРИАНТ УЧЁБЫ</span><div role="group" aria-label="Режим обучения"><button aria-pressed={mode==='standard'} onClick={()=>chooseMode('standard')}>С примерами калорий</button><button aria-pressed={mode==='gentle'} onClick={()=>chooseMode('gentle')}>Без подсчёта калорий</button></div><p>Оба варианта — один курс и одинаковая награда. Личные данные не нужны.</p></div>}
    <h2 className="academy-section-title">Уроки · 3–6 минут</h2>
    <div className="academy-lessons">{course.lessons.map((l,i)=><button key={l.id} type="button" disabled={busy} onClick={()=>loadLesson(l.id)}><span className={'academy-step'+(l.mastered?' done':'')}>{l.mastered?'✓':String(i+1).padStart(2,'0')}</span><span><b>{l.title}</b><small>{l.mastered?'Освоен · можно повторить':'Интерактивная практика'}</small></span><span aria-hidden="true">›</span></button>)}</div>
    <div className="academy-exam-invite"><span className="academy-eyebrow">ФИНАЛ</span><h2>Итоговый экзамен</h2><p>5 вопросов. Для зачёта — минимум 4 правильных, включая все вопросы безопасности.</p><button className="academy-primary" disabled={busy||!course.exam_available} onClick={()=>beginExam()}>{course.badge_earned?'Пройти экзамен снова':'Начать экзамен'} <span aria-hidden="true">→</span></button>{!course.exam_available&&<small>Откроется после всех уроков</small>}</div>
   </>}
   {lesson&&page==='lesson'&&<>
    <div className="academy-hero academy-lesson-hero"><div><span className="academy-eyebrow">УРОК · {course?.short}</span><h2>{lesson.title}</h2></div><Nex/></div>
    <div className="academy-speech"><Nex/><p>{lesson.scene}</p></div>
    <section className="academy-principles"><h2>Что важно понять</h2>{lesson.principle.map((p,i)=><div key={p}><span>{String(i+1).padStart(2,'0')}</span><p>{p}</p></div>)}</section>
    <Example key={lesson.id+lesson.mode} lesson={lesson}/>
    <button className="academy-primary" onClick={startPractice}>Начать практику <span aria-hidden="true">→</span></button>
    {lesson.sources.length>0&&<details className="academy-sources"><summary>Основания урока</summary>{lesson.sources.map((link,i)=><a key={link} href={link} target="_blank" rel="noopener noreferrer">Источник {i+1} ↗</a>)}</details>}
   </>}
   {(page==='practice'||page==='exam')&&activeQuestions&&<>
    <div className="academy-task-head"><span className="academy-eyebrow">{page==='exam'?'ПРОВЕРКА ЗНАНИЙ':review?'ОСВЕЖИМ ЗНАНИЯ':'САМОСТОЯТЕЛЬНО'}</span><h2>{page==='exam'?'Готов к экзамену?':lesson?.title}</h2><p>Не торопись. Выбери один ответ на каждый вопрос.</p><div className="academy-quiz-progress"><span>{Object.keys(answers).length}/{activeQuestions.length} отвечено</span><div><i style={{width:100*Object.keys(answers).length/activeQuestions.length+'%'}}/></div></div></div>
    <Quiz questions={activeQuestions} answers={answers} setAnswers={selectAnswers}/>
    <button className="academy-primary" disabled={busy||activeQuestions.some(q=>!answers[q.id])} onClick={()=>submit(page==='exam')}>{busy?'Проверяем…':page==='exam'?'Проверить экзамен':'Проверить ответы'} <span aria-hidden="true">→</span></button>
   </>}
   {verdict&&(page==='lesson-result'||page==='exam-result')&&<>
    <div className="academy-hero academy-result"><div><span className="academy-eyebrow">ТВОЙ РЕЗУЛЬТАТ</span><h2>{verdict.passed?(page==='exam-result'?'Курс освоен!':review?'Знания обновлены':'Урок освоен'):'Давай разберёмся'}</h2><p>{verdict.score} / {verdict.total} правильных ответов</p></div><Nex pose={verdict.passed?'celebrate':'encouraging'}/></div>
    {page==='exam-result'&&verdict.passed&&<div className="academy-reward"><span aria-hidden="true">◈</span><div><b>{verdict.awarded?'+5 алмазов':'Знак уже получен'}</b><small>{verdict.awarded?'Доступны через два календарных дня':'Повторное обучение не начисляет алмазы'}</small><p>{course?.badge}</p></div></div>}
    {!verdict.passed&&page==='exam-result'&&verdict.safety_passed===false&&<p className="academy-note">Нужно верно решить все вопросы безопасности. Никаких штрафов — прочитай разбор и попробуй снова.</p>}
    <FeedbackList feedback={verdict.feedback}/>
    {page==='exam-result'?<><button className="academy-primary" onClick={()=>verdict.passed?changePage('collection'):changePage('course')}>{verdict.passed?'Моя коллекция':'Вернуться к курсу'} →</button>{!verdict.passed&&<button className="academy-subtle" disabled={busy} onClick={()=>beginExam()}>Новая попытка</button>}</>:verdict.passed?<><button className="academy-primary" onClick={()=>review?changePage('catalog'):nextLesson()}>{review?'К урокам':'Продолжить обучение'} →</button>{onApply&&!review&&course&&<button className="academy-subtle" onClick={()=>onApply(course.target)}>Применить в приложении ↗</button>}</>:<button className="academy-primary" onClick={()=>{setAnswers({});changePage('practice')}}>Попробовать ещё раз →</button>}
   </>}
   {state&&page==='collection'&&<>
    <div className="academy-hero"><div><span className="academy-eyebrow">ЛИЧНАЯ КОЛЛЕКЦИЯ</span><h2>Твои <em>знания.</em></h2><p>Знаки за освоенные навыки, а не за время в приложении.</p></div><Nex pose={state.completed_count?'celebrate':'thinking'}/></div>
    {state.courses.map(c=><div className={'academy-badge '+(c.badge_earned?'earned':'')} key={c.id}><span className="academy-course-icon"><CourseIcon id={c.id}/></span><div><h3>{c.badge}</h3><span>{c.badge_earned?'Освоено · '+dateLabel(c.completed_on):'После сдачи курса'}</span></div><b>{c.badge_earned?'✓':'—'}</b></div>)}
    <div className="academy-badge"><span className="academy-course-icon"><BookIcon/></span><div><h3>Академия NEX: основы</h3><span>{state.all_badges?'Все три курса освоены':'Откроется после трёх курсов'}</span></div><b>{state.all_badges?'✓':'—'}</b></div>
    <p className="academy-foot">Это коллекционные знаки, а не медицинская или профессиональная квалификация. Они не публикуются автоматически.</p>
    <button className="academy-primary" onClick={()=>changePage('catalog')}>К Академии →</button>
   </>}
  </div>
 </section>
}
