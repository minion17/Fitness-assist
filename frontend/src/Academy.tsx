import {useEffect,useRef,useState} from 'react'
import {api,postJson} from './telegram'
import {useBack} from './back'
import {mascotImage,readMascotSkin} from './mascotSkins'
import type {EconomyState} from './Economy'
import {accountOwner} from './accountCache'
import {preferredMode,saveMode,getResume,saveResume,clearResume,restoreDraft,writeDraft,clearDraft,type Mode} from './academyResume'
import {GuidePoster,GuideFigure,GuideScene,hasGuideScene,GuideDiscovery,hasGuideDiscovery} from './AcademyGuideVisuals'
import DiamondGem from './DiamondGem'
import AcademyEmblem from './AcademyEmblem'
import Faq from './Faq'
import './academy.css'
import './academy-guides.css'

type Option={id:string;text:string}
type Question={id:string;prompt:string;options:Option[];safety_critical:boolean}
type Course={id:string;title:string;short:string;description:string;badge:string;target:string;badge_earned:boolean;completed_on:string|null}
type State={enabled:true;version:string;review_status:string;courses:Course[];completed_count:number;all_badges:boolean}
type Practice={title:string;situation:string;options:{id:string;text:string;feedback:string}[]}
type GuideSection={id:string;heading:string;paragraphs:string[];bullets?:{title:string;text:string}[];figure?:string|null;caption?:string|null;practice?:Practice|null}
type Guide={course_id:string;title:string;subtitle:string;intro:string;outcomes?:string[];sections:GuideSection[];nex:string;takeaway:string;sources:{name:string;url:string}[];mode:Mode;version:string;reading_revision?:string}
type Attempt={attempt_id:string;course_id:string;mode:Mode;version:string;questions:Question[]}
type Feedback={id:string;prompt:string;correct:boolean;correct_choice:string;explanation:string;safety_critical:boolean}
type Verdict={score:number;total:number;passed:boolean;feedback:Feedback[];state:State;awarded?:number;economy?:EconomyState;safety_passed?:boolean;course_id?:string}
type Page='catalog'|'lessons'|'guide'|'exam'|'exam-result'|'collection'|'faq'
export type AcademyFaqEntry={topic?:string;questionId?:number;contextual?:boolean}
type Props={entryCourse?:string;entryLesson?:string;entryFaq?:AcademyFaqEntry;onBack:()=>void;onEconomyChanged:(wallet:EconomyState)=>void;onApply?:(target:string)=>void}
export function AcademyEntry({title='Академия NEX',detail='Пойми, как работает твоё тело',onClick,compact=false}:{title?:string;detail?:string;onClick:()=>void;compact?:boolean}) {
 return <button type="button" className={'academy-entry'+(compact?' compact':'')} onClick={onClick}>
   <span className="academy-entry-mark" aria-hidden="true"><BookIcon/></span>
   <span><strong>{title}</strong><small>{detail}</small></span><span className="academy-arrow" aria-hidden="true">↗</span>
 </button>
}
function BookIcon(){return <svg viewBox="0 0 32 32" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 8c-3-3-8-4-12-2v19c4-2 9-1 12 2 3-3 8-4 12-2V6c-4-2-9-1-12 2v19"/><path d="M8 11l4 1m-4 4 4 1m8-5 4-1m-4 6 4-1"/></svg>}
function Tick({cross=false}:{cross?:boolean}){return <svg className="academy-tick" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={cross?'M7 7l10 10M17 7 7 17':'M5 12l4.5 4.5L19 7'}/></svg>}
function Quiz({questions,answers,setAnswers}:{questions:Question[];answers:Record<string,string>;setAnswers:(a:Record<string,string>)=>void}) {
 return <div className="academy-quiz">{questions.map((q,i)=><fieldset className="academy-question" key={q.id}>
    <legend><span className="academy-question-number">{String(i+1).padStart(2,'0')}</span>{q.prompt}</legend>
    {q.options.map(o=><label key={o.id} className={'academy-option'+(answers[q.id]===o.id?' chosen':'')}><input type="radio" name={q.id} value={o.id} checked={answers[q.id]===o.id} onChange={()=>setAnswers({...answers,[q.id]:o.id})}/><span className="academy-choice" aria-hidden="true">{answers[q.id]===o.id&&<Tick/>}</span><span>{o.text}</span></label>)}
   </fieldset>)}</div>
}
function GuidePractice({practice,id}:{practice:Practice;id:string}){
 const [chosen,setChosen]=useState<string>('')
 const option=practice.options.find(o=>o.id===chosen)
 return <section className="guide-practice" aria-label="Решение на практике">
   <span className="guide-practice-kicker">NEX · СИТУАЦИЯ ИЗ ЖИЗНИ</span>
   <fieldset><legend>{practice.title}</legend><p>{practice.situation}</p>
   {practice.options.map(o=><label className={'guide-practice-option'+(chosen===o.id?' chosen':'')} key={o.id}><input type="radio" name={'practice-'+id} value={o.id} checked={chosen===o.id} onChange={()=>setChosen(o.id)}/><span className="guide-practice-dot" aria-hidden="true"/><span>{o.text}</span></label>)}
   </fieldset>
   <div role="status" aria-live="polite" className={'guide-practice-result'+(option?' revealed':'')}>{option?<><b>Что скажет NEX</b><p>{option.feedback}</p></>:<span>Выбери вариант, чтобы увидеть объяснение. Без оценки и награды.</span>}</div>
 </section>
}
function FeedbackList({feedback}:{feedback:Feedback[]}) {
 const wrong=feedback.filter(f=>!f.correct),right=feedback.filter(f=>f.correct)
 const item=(f:Feedback)=><article className={'academy-review-item '+(f.correct?'is-correct':'is-incorrect')} key={f.id}>
  <span className="academy-review-mark"><Tick cross={!f.correct}/></span><div><h3>{f.prompt}</h3>
  {!f.correct&&<p className="academy-review-correction"><b>Верный ответ</b><span>{f.correct_choice}</span></p>}
  <p>{f.explanation}</p></div></article>
 const noun=(n:number)=>n===1?'ответ':n>1&&n<5?'ответа':'ответов'
 return <section className="academy-result-review" aria-label="Разбор ответов">
  <h2>Разбор <em>ответов</em></h2>
  {!!wrong.length&&<div className="academy-review-group"><h3>Стоит повторить <small>{wrong.length}</small></h3>{wrong.map(item)}</div>}
  {!!right.length&&<details className="academy-review-good" open={!wrong.length}><summary><span className="academy-review-mark"><Tick/></span><b>Верно · {right.length} {noun(right.length)}</b><span className="academy-review-chevron" aria-hidden="true">⌄</span></summary>{right.map(item)}</details>}
 </section>
}
function msg(e:unknown){return e instanceof Error?e.message:'Не удалось связаться с сервером.'}
function dateLabel(value:string|null){if(!value)return '';const [y,m,d]=value.split('-');return d&&m&&y?d+'.'+m+'.'+y.slice(-2):value}


function Nex({pose='thinking'}:{pose?:'thinking'|'celebrate'|'encouraging'}){return <img className="academy-nex" alt="" src={mascotImage(readMascotSkin(),pose)}/>}
const courseOrder=['training','recovery','nutrition']
const rank=(id:string)=>{const n=courseOrder.indexOf(id);return n<0?courseOrder.length:n}
function AcademyPortal({kind,title,meta,onClick}:{kind:'lessons'|'faq'|'collection';title:string;meta:string;onClick:()=>void}){
 const pose=kind==='lessons'?'encouraging':kind==='faq'?'thinking':'celebrate'
 return <button type="button" className={'academy-portal academy-portal--'+kind} aria-label={title} onClick={onClick}>
  <div className="academy-portal-copy"><span>{meta}</span><strong>{kind==='lessons'?<>Твои <em>уроки</em></>:kind==='faq'?<>Частые <em>вопросы</em></>:<>Мои <em>знания</em></>}</strong><b className="academy-portal-link" aria-hidden="true">↗</b></div>
  <img src={mascotImage(readMascotSkin(),pose)} className="academy-portal-nex" alt=""/>
 </button>
}
function BadgeEmblem({id}:{id:string}){return <AcademyEmblem name={id==='training'?'award-training':id==='recovery'?'award-recovery':id==='nutrition'?'award-nutrition':'award-academy'}/>}
function ExamPoster({verdict,course}:{verdict:Verdict;course?:Course}){
 const earned=verdict.passed&&(verdict.awarded??0)>0
 return <>
  <div className={'academy-result-poster '+(verdict.passed?'passed':'retry')+(earned?' newly-earned':'')}>
   <div className="academy-result-copy"><span className="academy-eyebrow">{course?.short?.toUpperCase()??'АКАДЕМИЯ NEX'} / РЕЗУЛЬТАТ</span>
    <h2>{verdict.passed?'Отличная':'Есть над чем'}<em>{verdict.passed?'работа!':'поработать'}</em></h2>
    <div className="academy-score"><strong>{verdict.score}</strong><span> / {verdict.total}</span></div>
    <p>верных ответов</p>
    <div className="academy-score-segments" aria-hidden="true">{Array.from({length:verdict.total},(_,i)=><i key={i} className={i<verdict.score?'correct':''}/>)}</div>
   </div><div className="academy-result-nex"><Nex pose={verdict.passed?'celebrate':'encouraging'}/>{earned&&<div className="academy-reward-sparkles" aria-hidden="true">{Array.from({length:5},(_,i)=><i key={i}/>)}</div>}</div>
  </div>
  {verdict.passed&&<section className={'academy-result-award '+(earned?'newly-earned':'')} aria-label={earned?'Новая награда':'Награда уже получена'}>
   <div className="academy-result-medal"><BadgeEmblem id={course?.id??verdict.course_id??''}/></div>
   <div className="academy-result-award-copy"><small>{earned?'НОВЫЙ ЗНАК':'ЗНАК УЖЕ ПОЛУЧЕН'}</small><h3>{course?.badge??'Знак Академии'}</h3>
   {earned?<><div className="academy-award-gems"><DiamondGem size={27}/><b>+{verdict.awarded} алмазов</b></div><p>Доступны через два календарных дня</p></>:<p>Повторное обучение не начисляет алмазы</p>}</div>
  </section>}
 </>
}

export default function Academy(props:Props){
 const {entryCourse,entryFaq,onBack,onEconomyChanged,onApply}=props
 const [owner]=useState(accountOwner),mounted=useRef(true)
 const current=()=>mounted.current&&accountOwner()===owner
 const [state,setState]=useState<State|null>(null),[page,setPage]=useState<Page>(entryFaq?'faq':'catalog'),[guide,setGuide]=useState<Guide|null>(null),[courseId,setCourseId]=useState(entryCourse??''),[mode,setMode]=useState<Mode>(()=>preferredMode(entryCourse??'',owner))
 const [attempt,setAttempt]=useState<Attempt|null>(null),[answers,setAnswers]=useState<Record<string,string>>({}),[verdict,setVerdict]=useState<Verdict|null>(null)
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loadKey,reload]=useState(0),[lessonCategory,setLessonCategory]=useState('all')
 const frame=useRef<HTMLElement|null>(null),heading=useRef<HTMLHeadingElement|null>(null),origin=useRef<Document['activeElement']>(null),pendingScroll=useRef(0),lastScroll=useRef(0)
 const course=state?.courses.find(c=>c.id===courseId)
 const courses=state?[...state.courses].sort((a,b)=>Number(a.badge_earned)-Number(b.badge_earned)||rank(a.id)-rank(b.id)):[]
 const categories=Array.from(new Set(courses.map(c=>c.short)))
 const visibleCourses=lessonCategory==='all'?courses:courses.filter(c=>c.short===lessonCategory)
 const recommended=courses.find(c=>!c.badge_earned)?.id
 const openGuide=async(id:string,selected:Mode=preferredMode(id,owner),scroll=0)=>{
  if(!current())return
  setBusy(true);setError('');setVerdict(null)
  try{
   const received=await api<Guide>('/api/academy/guides/'+encodeURIComponent(id)+'?mode='+selected)
   if(!current())return
   if(!received)throw Error('Не удалось открыть материал')
   const g={...received,reading_revision:received.reading_revision?received.reading_revision+'.interactive3':undefined}
   const previous=getResume(owner,g.version)
   // Layout revisions reset stale pixel offsets, not exam versions/drafts or badges.
   const outdated=Boolean(g.reading_revision&&previous?.kind==='guide'&&previous.courseId===g.course_id&&previous.readingRevision!==g.reading_revision)
   pendingScroll.current=!outdated&&Number.isFinite(scroll)?Math.max(0,scroll):0
   lastScroll.current=pendingScroll.current
   saveResume(owner,{version:g.version,courseId:g.course_id,mode:g.mode,kind:'guide',id:g.course_id,scroll:pendingScroll.current,readingRevision:g.reading_revision})
   setCourseId(g.course_id);setMode(g.mode);setGuide(g);setPage('guide')
  }catch(e){if(current())setError(msg(e))}finally{if(current())setBusy(false)}
 }
 useEffect(()=>{
  let alive=true;setBusy(true);setError('')
  api<State>('/api/academy').then(s=>{
   if(!alive||!current())return
   if(!s)throw Error('Нет связи с Академией')
   setState(s)
   if(!entryFaq&&entryCourse&&s.courses.some(c=>c.id===entryCourse)){
    const pointer=getResume(owner,s.version),selected=preferredMode(entryCourse,owner)
    void openGuide(entryCourse,selected,pointer?.kind==='guide'&&pointer.courseId===entryCourse&&pointer.mode===selected?pointer.scroll:0)
   }
  }).catch(e=>{if(alive&&current())setError(msg(e))}).finally(()=>{if(alive&&current())setBusy(false)})
  return()=>{alive=false}
 },[loadKey,entryCourse,entryFaq])
 useEffect(()=>{
  mounted.current=true
  const retired=()=>{if(accountOwner()!==owner)onBack()}
  window.addEventListener('nextly-account-retired',retired)
  origin.current=document.activeElement
  const old=document.body.style.overflow;document.body.style.overflow='hidden'
  return()=>{mounted.current=false;window.removeEventListener('nextly-account-retired',retired);document.body.style.overflow=old;if(origin.current instanceof HTMLElement)origin.current.focus()}
 },[])
 useEffect(()=>{
  heading.current?.focus({preventScroll:true})
  if(frame.current)frame.current.scrollTop=page==='guide'?pendingScroll.current:0
 },[page,guide])
 const saveReading=()=>{
  if(page!=='guide'||!guide||!current()||!frame.current)return
  const scroll=Math.max(0,frame.current.scrollTop)
  // Keep writes modest, but always save the final position on explicit exit/back.
  if(Math.abs(scroll-lastScroll.current)<12)return
  lastScroll.current=scroll
  saveResume(owner,{version:guide.version,courseId:guide.course_id,mode:guide.mode,kind:'guide',id:guide.course_id,scroll,readingRevision:guide.reading_revision})
 }
 const setReadingPosition=()=>{
  if(page==='guide'&&guide&&current()&&frame.current){saveResume(owner,{version:guide.version,courseId:guide.course_id,mode:guide.mode,kind:'guide',id:guide.course_id,scroll:Math.max(0,frame.current.scrollTop),readingRevision:guide.reading_revision})}
 }
 const exit=()=>{setReadingPosition();onBack()}
 const back=()=>{
  setError('')
  if(page==='catalog')exit()
  else if(page==='guide'){setReadingPosition();setPage('lessons')}
  else if(page==='lessons')setPage('catalog')
  else if(page==='collection')setPage('catalog')
  else if(page==='faq'){if(entryFaq?.contextual)exit();else setPage('catalog')}
  else if(page==='exam'||page==='exam-result')void openGuide(courseId,mode)
 }
 useBack(back)
 const chooseGuide=(id:string)=>{
  if(!state||busy)return
  const pointer=getResume(owner,state.version),selected=preferredMode(id,owner)
  void openGuide(id,selected,pointer?.kind==='guide'&&pointer.courseId===id&&pointer.mode===selected?pointer.scroll:0)
 }
 const chooseMode=(selected:Mode)=>{
  if(!guide||busy||selected===mode)return
  saveMode(selected,owner);void openGuide(guide.course_id,selected,frame.current?.scrollTop??0)
 }
 const beginExam=async(target=course,selected:Mode=mode)=>{
  if(!target||busy||!current())return
  setBusy(true);setError('');setAnswers({});setVerdict(null)
  try{
   const x=await api<Attempt>('/api/academy/exams/start',postJson({course_id:target.id,mode:selected,guide:true}))
   if(!current())return
   if(!x)throw Error('Не удалось начать проверку знаний')
   const sc={kind:'exam' as const,version:x.version,courseId:x.course_id,mode:x.mode,id:x.attempt_id}
   saveResume(owner,sc);setCourseId(x.course_id);setMode(x.mode);setAttempt(x);setAnswers(restoreDraft(owner,sc,x.questions));setPage('exam')
  }catch(e){if(current())setError(msg(e))}finally{if(current())setBusy(false)}
 }
 const scope=()=>attempt?{kind:'exam' as const,version:attempt.version,courseId:attempt.course_id,mode:attempt.mode,id:attempt.attempt_id}:null
 const selectAnswers=(values:Record<string,string>)=>{
  if(!current()||busy)return
  const sc=scope();if(sc&&attempt)writeDraft(owner,sc,attempt.questions,values)
  setAnswers(values)
 }
 const submit=async()=>{
  if(busy||!current()||!attempt||attempt.questions.some(q=>!answers[q.id]))return
  setBusy(true);setError('')
  try{
   const r=await api<Verdict>('/api/academy/exams/'+attempt.attempt_id+'/submit',postJson({answers}))
   if(!current())return
   if(!r)throw Error('Нет подтверждения от сервера. Попробуй снова.')
   const sc=scope();if(sc){clearDraft(owner,sc);if(r.passed)clearResume(owner,sc.version,sc.courseId,sc.id)}
   setState(r.state);setVerdict(r);if(r.economy)onEconomyChanged(r.economy);setPage('exam-result')
  }catch(e){if(current())setError(msg(e))}finally{if(current())setBusy(false)}
 }
 const continueGuide=()=>{
  if(!state||busy)return
  const pointer=getResume(owner,state.version)
  const saved=state.courses.find(c=>c.id===pointer?.courseId&&!c.badge_earned)
  const next=saved??courses.find(c=>!c.badge_earned)
  if(!next){setPage('collection');return}
  const selected=preferredMode(next.id,owner)
  if(saved&&pointer?.kind==='exam'&&pointer.mode===selected){void beginExam(next,selected);return}
  void openGuide(next.id,selected,pointer?.kind==='guide'&&pointer.courseId===next.id&&pointer.mode===selected?pointer.scroll:0)
 }
 const title=page==='catalog'?'Академия NEX':page==='lessons'?'Уроки':page==='guide'?guide?.title??'Материал':page==='exam'?'Проверка знаний':page==='exam-result'?'Результат':page==='faq'?'Частые вопросы':'Коллекция знаний'
 if(!current())return null
 return <section className="academy-overlay" role="dialog" aria-modal="true" aria-label="Академия NEX" ref={frame} onScroll={saveReading}>
  <div className="academy-shell">
   <header className="academy-top"><button className="academy-back" onClick={back} type="button" aria-label="Назад">‹ <span>Назад</span></button><span>NEXTLY / ACADEMY</span><button type="button" className="academy-close" aria-label="Выйти из Академии" onClick={exit}>×</button></header>
   <h1 className="academy-sr-heading" tabIndex={-1} ref={heading}>{title}</h1>
   {!state&&<div className="academy-loading" role="status">{busy?'Открываем Академию…':'Академия пока недоступна'}</div>}
   {error&&<div className="academy-error" role="alert"><p>{error}</p>{!state?<button className="academy-primary" onClick={()=>reload(v=>v+1)}>Повторить загрузку</button>:page==='exam'?<button className="academy-subtle" onClick={back}>Вернуться к материалу</button>:null}</div>}
   {state&&page==='catalog'&&<>
    <div className="academy-catalog-intro"><span className="academy-eyebrow">АКАДЕМИЯ NEX</span><h2>Больше сил.<br/><em>Больше жизни.</em></h2><p>Знания, которые помогают лучше понимать своё тело и менять привычки.</p></div>
    <div className="academy-portal-list">
      <AcademyPortal kind="lessons" title="Уроки" meta={'МАТЕРИАЛЫ · '+courses.length} onClick={()=>{setLessonCategory('all');setPage('lessons')}}/>
      <AcademyPortal kind="faq" title="Частые вопросы" meta="СПРАВОЧНИК NEX" onClick={()=>setPage('faq')}/>
      <AcademyPortal kind="collection" title="Мои знания" meta={state.completed_count+' / '+courses.length+' · УРОКИ ОСВОЕНЫ'} onClick={()=>setPage('collection')}/>
    </div>
    {getResume(owner,state.version)&&<button className="academy-primary" disabled={busy} onClick={continueGuide}>{state.all_badges?'Моя коллекция':'Продолжить обучение'} <span aria-hidden="true">→</span></button>}
    <p className="academy-foot">Образовательные материалы для взрослых. Источники и рекомендации по безопасности в каждом уроке.</p>
   </>}
   {state&&page==='lessons'&&<>
    <div className="academy-catalog-intro"><span className="academy-eyebrow">АКАДЕМИЯ NEX / УРОКИ</span><h2>Развивай <em>себя.</em></h2><p>Выбери тему, прочитай материал и проверь, что запомнил.</p></div>
    <div className="academy-lesson-filters" role="group" aria-label="Темы уроков"><button aria-pressed={lessonCategory==='all'} onClick={()=>setLessonCategory('all')}>Все · {courses.length}</button>{categories.map(cat=><button key={cat} aria-pressed={lessonCategory===cat} onClick={()=>setLessonCategory(cat)}>{cat}</button>)}</div>
    {[false,true].map(completed=>{const group=visibleCourses.filter(c=>c.badge_earned===completed);if(!group.length)return null
     return <section key={String(completed)} className="academy-status-group" aria-label={completed?'Завершённые уроки':'Незавершённые уроки'}>
      <h3>{completed?'Уже освоено':'Твой следующий шаг'} <small>{group.length}</small></h3>
      {Array.from(new Set(group.map(c=>c.short))).map(cat=><section className="academy-lesson-group" key={cat} aria-label={cat}><h4>{cat}</h4><div className="guide-catalog-list">{group.filter(c=>c.short===cat).map(c=><button type="button" className="guide-catalog-card" onClick={()=>chooseGuide(c.id)} disabled={busy} key={c.id} aria-label={c.title} aria-description={c.badge_earned?'Освоено':c.id===recommended?'Рекомендуемый следующий урок':undefined}><GuidePoster id={c.id} title={c.title} compact completed={c.badge_earned}/></button>)}</div></section>)}
     </section>})}
    <button className="academy-subtle" disabled={busy} onClick={continueGuide}>{state.all_badges?'Моя коллекция':'Продолжить обучение'} →</button>
   </>}
   {state&&page==='faq'&&<Faq embedded initialTopic={entryFaq?.topic} initialQuestionId={entryFaq?.questionId} onBack={back} onNavigate={()=>{if(frame.current)frame.current.scrollTop=0}}/>}
   {state&&guide&&course&&page==='guide'&&<>
    <GuidePoster id={guide.course_id} subtitle={guide.subtitle}/>
    {guide.course_id==='nutrition'&&<div className="guide-mode" role="group" aria-label="Вариант чтения"><span>Примеры:</span><button aria-pressed={mode==='standard'} disabled={busy} onClick={()=>chooseMode('standard')}>С расчётом калорий</button><button aria-pressed={mode==='gentle'} disabled={busy} onClick={()=>chooseMode('gentle')}>Без подсчёта калорий</button></div>}
    <article className="guide-article" aria-label={guide.title}>
     <p className="guide-lead">{guide.intro}</p>
     {!!guide.outcomes?.length&&<section className="guide-outcomes" aria-label="Чему ты научишься"><h3>После этого урока <em>ты сможешь</em></h3><ul>{guide.outcomes.map((outcome,i)=><li key={outcome}><span aria-hidden="true">{String(i+1).padStart(2,'0')}</span><b>{outcome}</b></li>)}</ul></section>}
     {guide.sections[0]&&<GuideScene course={guide.course_id} section={guide.sections[0].id}/>}
     {guide.sections.map((s,i)=>{const picture=hasGuideScene(guide.course_id,s.id),discovery=hasGuideDiscovery(s.figure??'',s.bullets);return <section className="guide-section" key={s.id} id={'guide-'+s.id}>
      <div className="guide-section-heading"><span aria-hidden="true">{String(i+1).padStart(2,'0')}</span><h2>{s.heading}</h2></div>
      {s.paragraphs.map((p,j)=><p key={j}>{p}</p>)}
      {!discovery&&s.bullets?.length&&<ul className="guide-points">{s.bullets.map((point,j)=><li key={j}><b>{point.title}</b><span>{point.text}</span></li>)}</ul>}
      {picture&&i>0&&<GuideScene course={guide.course_id} section={s.id}/>}
      {discovery&&s.bullets&&s.figure?<GuideDiscovery key={guide.course_id+mode+s.id} kind={s.figure} points={s.bullets} scope={[guide.version,guide.reading_revision?.replace(/\.interactive[23]$/,'.interactive1')??'interactive1',guide.course_id,mode,s.id].join('.')} owner={owner}/>:s.figure&&<GuideFigure key={s.figure+mode} kind={s.figure} mode={mode} caption={s.caption}/>}
      {s.practice&&<GuidePractice key={guide.course_id+mode+s.id} id={guide.course_id+s.id} practice={s.practice}/>}
      {i===guide.sections.length-2&&guide.nex&&<aside className="guide-nex-note"><Nex/><div><b>NEX</b><p>{guide.nex}</p></div></aside>}</section>})}
     <section className="guide-takeaway"><h2>Что важно запомнить</h2><p>{guide.takeaway}</p><button className="academy-primary" disabled={busy} onClick={()=>beginExam()}>{course.badge_earned?'Повторить проверку знаний':'Проверить знания'} <span aria-hidden="true">→</span></button><p className="guide-cta-copy">5 практических вопросов · без таймера. {course.badge_earned?'Знак уже получен.':'За первое успешное прохождение — знак и 5 алмазов.'}</p></section>
     <details className="guide-source"><summary>На чём основан материал</summary>{guide.sources.map(s=><a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">{s.name} ↗</a>)}<p>Образовательный материал, не индивидуальная медицинская рекомендация.</p></details>
    </article>
   </>}
   {page==='exam'&&attempt&&<>
    <div className="academy-task-head"><span className="academy-eyebrow">ПРОВЕРКА ЗНАНИЙ · {course?.short}</span><h2>Применим знания</h2><p>Выбери наиболее разумный вариант в каждой ситуации. Не торопись.</p><div className="academy-quiz-progress"><span>{Object.keys(answers).length}/{attempt.questions.length} отвечено</span><div><i style={{width:100*Object.keys(answers).length/attempt.questions.length+'%'}}/></div></div></div>
    <Quiz questions={attempt.questions} answers={answers} setAnswers={selectAnswers}/>
    <button className="academy-primary" disabled={busy||attempt.questions.some(q=>!answers[q.id])} onClick={submit}>{busy?'Проверяем…':'Проверить ответы'} <span aria-hidden="true">→</span></button>
   </>}
   {verdict&&page==='exam-result'&&<>
    <ExamPoster verdict={verdict} course={course}/>
    {!verdict.passed&&verdict.safety_passed===false&&<p className="academy-note">Нужно верно решить все вопросы безопасности. Никаких штрафов — прочитай разбор и попробуй снова.</p>}
    <FeedbackList feedback={verdict.feedback}/>
    {verdict.passed?<><button className="academy-primary" onClick={()=>setPage('collection')}>Моя коллекция →</button>{onApply&&course&&<button className="academy-subtle" onClick={()=>onApply(course.target)}>К практике в приложении ↗</button>}</>:<><button className="academy-primary" onClick={()=>beginExam()} disabled={busy}>Новая попытка →</button><button className="academy-subtle" onClick={back}>Вернуться к материалу</button></>}
   </>}
   {state&&page==='collection'&&<>
    <div className="academy-knowledge-poster"><div><span className="academy-eyebrow">ЛИЧНАЯ КОЛЛЕКЦИЯ</span><h2>Мои <em>знания</em></h2><strong>{state.completed_count}<small> / {courses.length}</small></strong><p>Уроки освоены. Каждый знак — результат проверки знаний.</p></div><Nex pose={state.completed_count?'celebrate':'thinking'}/></div>
    <h2 className="academy-collection-heading">Знаки <em>навыков</em></h2>
    {courses.map(c=><div className={'academy-badge academy-knowledge-badge '+(c.badge_earned?'earned':'')} key={c.id}><span className="academy-course-icon"><BadgeEmblem id={c.id}/></span><div><h3>{c.badge}</h3><span>{c.badge_earned?'Освоено · '+dateLabel(c.completed_on):'Откроется после проверки знаний'}</span></div><b>{c.badge_earned?'✓':'○'}</b></div>)}
    <div className={'academy-badge academy-knowledge-badge '+(state.all_badges?'earned':'')}><span className="academy-course-icon"><BookIcon/></span><div><h3>Академия NEX: основы</h3><span>{state.all_badges?'Все три основы освоены':'За три освоенные основы'}</span></div><b>{state.all_badges?'✓':'○'}</b></div>
    <p className="academy-foot">Коллекционные знаки, не медицинская или профессиональная квалификация. Не публикуются автоматически.</p>
    <button className="academy-primary" onClick={()=>setPage('lessons')}>К урокам →</button>
   </>}
  </div>
 </section>
}
