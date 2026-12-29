// A journal-based planning aid, not a physiological measurement or medical clearance.
import { useEffect, useState } from 'react'
import MuscleMap from './MuscleMap'
import { MUSCLES, type Muscle } from './muscles'
import { api } from './telegram'
import { useBack } from './back'
import { Icon, type IconName } from './icons'
import { Mascot } from './Mascot'
import './MuscleReadiness.css'

type State = Record<string, { ready: number; hours_left: number; sets: number }>
type Data = {status:'loading'|'error'} | {status:'ready'; muscles:State}

// Coarse bands intentionally avoid suggesting a precise time of recovery.
function hoursBand(hours: number) {
  const end=Math.max(12,Math.ceil(hours/12)*12)
  return end===12?'до 12 ч':`≈ ${end-12}–${end} ч`
}
function loadBand(ready: number) {
  const remaining=1-ready
  return remaining>=.8?{type:'high',text:'Большой остаток'}:remaining>=.4?{type:'medium',text:'Средний остаток'}:{type:'low',text:'Небольшой остаток'}
}
const tips:{icon:IconName;title:string;description:string}[]=[
  {icon:'moon',title:'Сон и паузы',description:'Дай себе достаточно времени для сна, особенно после тяжёлых нагрузок.'},
  {icon:'drop',title:'Вода и питание',description:'Поддерживай водный баланс, достаточную калорийность и белок в рационе.'},
  {icon:'heart',title:'Лёгкое движение',description:'Прогулка и комфортная подвижность вместо тяжёлых подходов, если мышцы ещё болят.'},
  {icon:'clock',title:'Проверка на разминке',description:'Сравни движение, привычный вес и ощущение усилия. При ухудшении снизь нагрузку или перенеси тяжёлую тренировку.'},
]

export default function MuscleReadiness({ upcoming = [],onBack }: { upcoming?: string[];onBack:()=>void }) {
  const [data,setData] = useState<Data>({status:'loading'})
  const [attempt,setAttempt] = useState(0)
  useBack(onBack)
  useEffect(()=>{window.scrollTo(0,0)},[])
  useEffect(()=>{
    let active=true
    api<{ muscles: State }>('/api/muscles/readiness').then(r=>{
      if(!r?.muscles||typeof r.muscles!=='object'||Array.isArray(r.muscles)||Object.values(r.muscles).some(s=>!s||!Number.isFinite(s.ready)||s.ready<0||s.ready>1||!Number.isFinite(s.hours_left)||s.hours_left<=0||!Number.isFinite(s.sets)||s.sets<0))throw Error('invalid readiness')
      if(active)setData({status:'ready',muscles:r.muscles})
    }).catch(()=>{if(active)setData({status:'error'})})
    return ()=>{active=false}
  },[attempt])
  const tired=data.status==='ready'?Object.entries(data.muscles).sort((a,b)=>a[1].ready-b[1].ready):[]
  const clash=tired.filter(([m,s])=>upcoming.includes(m)&&s.ready<.75)
  const name=(m:string)=>MUSCLES[m as Muscle]??m
  return <section className="recovery-page" aria-label="Готовность мышц">
    <div className="coach-page-top"><span>NEXTLY / ВОССТАНОВЛЕНИЕ</span><button className="link" type="button" onClick={onBack} aria-label="Назад к тренеру">Назад</button></div>
    <header className="recovery-hero">
      <div className="recovery-copy"><span>NEX / ТВОЙ ТРЕНЕР</span><h1>Готовность <em>мышц</em></h1><p>Оцени нагрузку перед следующей тренировкой.</p></div>
      <div className="recovery-nex"><Mascot decorative emotion="encouraging"/></div>
    </header>
    <section className="recovery-map-panel card" aria-label="Карта восстановления">
      <div className="recovery-section-head"><h2>Карта <em>восстановления</em></h2><span>По журналу</span></div>
      {data.status==='loading'?<p className="sub" role="status">Проверяем последние тренировки…</p>:data.status==='error'?<div className="recovery-empty"><p className="error" role="alert">Не удалось получить данные о нагрузке.</p><button className="btn btn-ghost" type="button" onClick={()=>{setData({status:'loading'});setAttempt(a=>a+1)}}>Повторить</button></div>:<>
        <MuscleMap heat={Object.fromEntries(tired.map(([m,s])=>[m,1-s.ready]))} heatLabel="Остаток расчётного окна восстановления" />
        <p className="recovery-map-caption">Цвет показывает остаток расчётного окна отдыха, а серый — отсутствие текущей оценки.</p>
        {tired.length?<>
          <div className="recovery-list-heading"><span>Недавняя нагрузка</span><span>Осталось по модели</span></div>
          <ul className="recovery-muscles">{tired.map(([m,s])=>{const band=loadBand(s.ready);return <li key={m}>
            <span className="recovery-muscle-main"><i className={`recovery-dot ${band.type}`}/><span><strong>{name(m)}</strong><small>{band.text}</small></span></span>
            <strong className="recovery-time">{hoursBand(s.hours_left)}</strong>
          </li>})}</ul>
        </>:<div className="recovery-empty"><strong>Нет недавних нагрузок в расчёте</strong><p className="sub">Записи за последние дни не попали в окно модели. Это не значит, что мышцы полностью восстановились.</p></div>}
      </>}
      <p className="recovery-model-note">Расчётный ориентир, не измерение готовности организма.</p>
    </section>
    {data.status==='ready'&&clash.length>0&&<section className="recovery-next" aria-label="Подсказка к тренировке">
      <span className="recovery-next-icon"><Icon name="clock" size={22}/></span><div><h3>В следующей тренировке: {clash.map(([m])=>name(m).toLowerCase()).join(', ')}</h3><p>По журналу этим мышцам может требоваться дополнительный отдых. Проверь самочувствие на разминке; при усталости выбери лёгкий вариант или перенеси тяжёлую нагрузку.</p></div>
    </section>}
    <section className="recovery-guide" aria-label="Рекомендации по восстановлению">
      <div className="recovery-section-head"><h2>Как восстановиться</h2></div>
      <div className="recovery-window"><div><strong>48–72 <small>ч</small></strong><span>Окно отдыха в модели</span></div><p>Не строгий срок. После непривычной или тяжёлой нагрузки отдых может быть дольше; лёгкую нагрузку иногда можно повторить раньше.</p></div>
      <div className="recovery-tips">{tips.map(t=><article key={t.title}><span className="recovery-tip-icon"><Icon name={t.icon} size={22}/></span><div><h3>{t.title}</h3><p>{t.description}</p></div></article>)}</div>
      <p className="recovery-safety">Резкая боль, выраженный отёк или необычная слабость — повод прекратить нагрузку и обратиться за медицинской оценкой.</p>
    </section>
    <details className="recovery-method"><summary>Как NEX рассчитывает время</summary><p>По последней записанной тренировке каждой мышцы: основной подход считается за 1, вспомогательный — за 0,5. До 6 условных подходов модель отводит 48 ч, больше — 72 ч. Она не измеряет усталость, не учитывает сон, боль, другие виды активности и не подтверждает восстановление.</p><p>Окно 48–72 ч — внутреннее упрощение приложения, не универсальная спортивная норма. Подробнее: <a href="https://www.acsm.org/docs/default-source/publications-files/intro-to-exsci-3_sample-chapter-3.pdf#page=9" target="_blank" rel="noreferrer">ACSM: физиология нагрузки</a>; <a href="https://health.clevelandclinic.org/should-you-workout-when-sore" target="_blank" rel="noreferrer">Cleveland Clinic: тренировка при мышечной боли</a>.</p></details>
  </section>
}
