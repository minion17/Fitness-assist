import { useEffect, useRef, useState } from 'react'
import { accountOwner } from './accountCache'
import { useBack } from './back'
import { Icon, type IconName } from './icons'
import { api, tg } from './telegram'
import { nexFile } from './mascotSkins'
import { Chevron } from './ui'
import './NextlyPro.css'

type Offer = { sku: "pro_30" | "pro_365"; stars: number; days: number }
type Subscription = { active: boolean; expires_at: string | null; checkout_available: boolean; test_mode?: boolean; offers?: Offer[] }
type Status = { owner: number | null; value: Subscription | null; error: boolean }
type Feature = { icon: IconName; title: string; copy: string }
const nex = nexFile('white/happy-still')
const pillars = [
  { id: 'training', icon: 'dumbbell' as const, label: '01 / ТРЕНИРОВКИ', title: 'Персональная программа', subtitle: 'Тренируйся по плану, который учитывает твой уровень и условия.', preview: 'Адаптивная прогрессия', points: ['Циклы тренировок и дни восстановления', 'Подбор упражнений под доступный инвентарь', 'Изменение нагрузки по фактическим подходам', 'Пересмотр плана и переход к новому циклу'], detailLabel: 'Подробнее о тренировках' },
  { id: 'nutrition', icon: 'utensils' as const, label: '02 / ПИТАНИЕ', title: 'Персональный рацион', subtitle: 'Планируй питание под цель, бюджет и образ жизни.', preview: 'Покупки и готовка', points: ['Меню с КБЖУ и порциями на каждого', 'Список покупок и целые упаковки', 'Учёт предпочтений и пищевых ограничений', 'Замена блюд и удобный режим готовки'], detailLabel: 'Подробнее о рационе' },
] as const
const planned: Feature[] = [
  { icon: 'sparkles', title: 'Умный NEX', copy: 'Персональные наблюдения и разбор результатов.' },
  { icon: 'target', title: 'Расширенные отчёты', copy: 'Связь динамики тренировок, питания, сна и привычек.' },
  { icon: 'bolt', title: 'AI-дневник питания', copy: 'Дополнительные возможности и лимиты анализа фото.' },
  { icon: 'star', title: 'Эксклюзивное оформление', copy: 'Новые облики NEX, анимации и оформление.' },
]

// Settings is not a sales page. A compact access-management route appears only
// for a confirmed subscriber (or a failed status check, so access is never stranded).
export function SubscriptionSettingsEntry({canEdit,onOpen}:{canEdit:boolean;onOpen:()=>void}) {
 const owner=accountOwner()
 const [status,setStatus]=useState<{owner:number|null;show:boolean}|null>(null)
 useEffect(()=>{
   let stale=false
   if(!canEdit||owner===null)return
   void api<Subscription>('/api/subscription').then(value=>{
     if(stale||accountOwner()!==owner)return
     setStatus({owner,show:typeof value?.active!=='boolean'||value.active})
   }).catch(()=>{if(!stale&&accountOwner()===owner)setStatus({owner,show:true})})
   return ()=>{stale=true}
 },[owner,canEdit])
 if(!canEdit||owner===null||status?.owner!==owner||!status.show)return null
 return <button type="button" className="subscription-settings-entry" onClick={onOpen} aria-label="Управление подпиской"><Icon name="wallet" size={19}/><span>Управление подпиской</span><Chevron dir="right"/></button>
}

function ProPillars() {
  const [expanded,setExpanded]=useState<Record<string,boolean>>({})
  return <section className="nextly-pro-pillars" aria-label="Что входит в PRO">
    <header className="nextly-pro-section-head"><h2>Что входит <em>в PRO</em></h2><span>ПЕРСОНАЛЬНО</span></header>
    {pillars.map(p=> <article className={'nextly-pro-pillar '+p.id} key={p.id}>
      <div className="nextly-pro-pillar-body">
        <div className="nextly-pro-pillar-copy"><span className="nextly-pro-kicker"><Icon name={p.icon} size={16}/>{p.label}</span><h3>{p.title}</h3><p>{p.subtitle}</p></div>
        {p.id==='training'? <div className="nextly-pro-example training-example" aria-hidden="true"><div className="example-kicker"><Icon name="progress" size={13}/>НАПРАВЛЕНИЕ</div><svg viewBox="0 0 124 66" preserveAspectRatio="none"><defs><linearGradient id="pro-chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".24"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs><path className="example-grid" d="M4 13H120M4 34H120M4 55H120"/><path fill="url(#pro-chart-fill)" d="M5 50L26 40L42 43L63 28L81 35L100 19L119 8V66H5Z"/><path className="example-trend" d="M5 50L26 40L42 43L63 28L81 35L100 19L119 8"/>{[[5,50],[26,40],[42,43],[63,28],[81,35],[100,19],[119,8]].map(([x,y])=><circle key={x} cx={x} cy={y} r={2.2}/>)}</svg><div className="example-days"><span>Блок 1</span><span>Блок 2</span></div><small>Пример графика</small></div>:
        <div className="nextly-pro-example nutrition-example" aria-hidden="true"><img src="/images/recipes/beef-buckwheat.jpg" alt=""/><div><span className="example-food-title">Меню на день</span><i/><i/><i/></div><small>Пример подачи</small></div>}
      </div>
      <div className="nextly-pro-pillar-bottom"><span><Icon name={p.id==='training'?'progress':'wallet'} size={17}/>{p.preview}</span><button aria-expanded={!!expanded[p.id]} aria-label={p.detailLabel} onClick={()=>setExpanded(old=>({...old,[p.id]:!old[p.id]}))}>{expanded[p.id]?'Свернуть':'Подробнее'}<Chevron dir="down"/></button></div>
      {expanded[p.id]&&<ul className="nextly-pro-pillar-details">{p.points.map(point=><li key={point}><Icon name="tick" size={16}/>{point}</li>)}</ul>}
    </article>)}
  </section>
}
function Roadmap() {
  return <section className="nextly-pro-features card nextly-pro-future" aria-label="В планах">
    <header className="nextly-pro-roadmap-head"><div><span>РАЗВИТИЕ PRO</span><h2>В планах</h2></div><span className="nextly-pro-soon">План</span></header>
    <div className="nextly-pro-roadmap-grid">{planned.map(f=><div className="nextly-pro-feature" key={f.title}>
      <span className="nextly-pro-icon"><Icon name={f.icon} size={20}/></span><h3>{f.title}</h3><p>{f.copy}</p>
    </div>)}</div>
    <p className="nextly-pro-roadmap-note">Будущие функции не входят в текущее предложение.</p>
  </section>
}

const comparison = [
  { title: 'Дневник питания и воды', icon: 'drop', free: true },
  { title: 'Готовые программы', icon: 'dumbbell', free: true },
  { title: 'Привычки и рецепты', icon: 'check', free: true },
  { title: 'Персональная программа', icon: 'target', free: false },
  { title: 'Адаптация персонального плана', icon: 'progress', free: false },
  { title: 'Персональный рацион и покупки', icon: 'utensils', free: false },
] as const
function PlanComparison() {
  return <section className="nextly-pro-compare" aria-label="Разница между бесплатной версией и PRO">
    <header className="nextly-pro-compare-head"><h2>Сравнение <em>тарифов</em></h2></header>
    <table aria-label="Возможности FREE и PRO" className="nextly-pro-comparison">
      <thead><tr><th scope="col"><span className="comparison-legend">Что входит</span></th><th scope="col"><div className="comparison-free"><b>FREE</b><small>Базовый</small></div></th><th scope="col"><div className="comparison-paid"><b>PRO</b><small>Персональный</small></div></th></tr></thead>
      <tbody>{comparison.map(row=><tr key={row.title}><th scope="row"><div className="comparison-feature"><Icon name={row.icon} size={16}/><span>{row.title}</span></div></th><td><span className={row.free?'comparison-mark yes':'comparison-mark no'} aria-label={row.free?'Включено':'Не входит'}>{row.free?<Icon name="tick" size={16}/>:<span aria-hidden="true">—</span>}</span></td><td><span className="comparison-mark pro" aria-label="Включено"><Icon name="tick" size={17}/></span></td></tr>)}</tbody>
    </table>
    <p className="comparison-caption">PRO добавляет индивидуальный план, а базовые возможности остаются с тобой.</p>
  </section>
}
function ProArtwork() {
  return <div className="nextly-pro-art" aria-hidden="true">
    <svg className="pro-orbit-art" viewBox="0 0 240 240" fill="none">
      <ellipse cx="120" cy="120" rx="103" ry="56" transform="rotate(-27 120 120)" stroke="currentColor" strokeOpacity=".23" strokeWidth="1"/>
      <ellipse cx="120" cy="120" rx="89" ry="52" transform="rotate(27 120 120)" stroke="currentColor" strokeOpacity=".10" strokeWidth=".8"/>
      <circle cx="208" cy="69" r="2" fill="currentColor" fillOpacity=".55"/>
    </svg>
    <img src={nex} alt=""/>
  </div>
}

export default function NextlyPro({ canEdit, onBack, backLabel = 'Назад в настройки', onContinue }: { canEdit: boolean; onBack: () => void; backLabel?: string; onContinue?: () => void }) {
  const owner=accountOwner()
  const [status,setStatus]=useState<Status|null>(null)
  const [reload,setReload]=useState(0)
  const [checking,setChecking]=useState(false)
  const [period,setPeriod]=useState<'month'|'year'>('month')
  const [payState,setPayState]=useState<{ owner: number|null; text: string; busy: boolean }|null>(null)
  const mounted=useRef(true)
  const opening=useRef(false)
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false}},[])
  useBack(onBack)
  useEffect(()=>{window.scrollTo(0,0)},[])
  useEffect(()=>{
    let stale=false
    if(!canEdit)return
    setChecking(true)
    void api<Subscription>('/api/subscription').then(value=>{
      if(stale||accountOwner()!==owner)return
      if(!value||typeof value.active!=='boolean'||typeof value.checkout_available!=='boolean'||(value.expires_at!==null&&(typeof value.expires_at!=='string'||!Number.isFinite(Date.parse(value.expires_at)))))throw new Error('Invalid subscription status')
      setStatus({owner,value,error:false})
    }).catch(()=>{if(!stale&&accountOwner()===owner)setStatus({owner,value:null,error:true})}).finally(()=>{if(!stale&&accountOwner()===owner)setChecking(false)})
    return ()=>{stale=true}
  },[canEdit,owner,reload])
  const current=canEdit&&status?.owner===owner?status:null
  const active=current?.value?.active===true
  const expiry=active&&current?.value?.expires_at?new Intl.DateTimeFormat('ru-RU',{dateStyle:'long'}).format(new Date(current.value.expires_at)):null
  const testMode=current?.value?.test_mode===true&&current.value.checkout_available&&!active
  const offer=testMode&&Array.isArray(current?.value?.offers)?current.value.offers.find(o=>
    o?.sku===(period==='month'?'pro_30':'pro_365')&&Number.isSafeInteger(o.stars)&&o.stars>0&&o.days===(period==='month'?30:365)):undefined
  const canOpen=!!(offer&&tg?.openInvoice&&canEdit&&owner!==null&&!checking)
  async function openTestInvoice(){
    if(!canOpen||!offer||opening.current||!tg?.openInvoice)return
    opening.current=true
    const update=(text:string,busy:boolean)=>{if(mounted.current&&accountOwner()===owner)setPayState({owner,text,busy})}
    update('Открываем тестовый счёт…',true)
    try{
      const result=await api<{invoice_link:string;test_mode:boolean}>('/api/subscription/checkout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sku:offer.sku})})
      if(!mounted.current||accountOwner()!==owner){opening.current=false;return}
      if(result?.test_mode!==true||typeof result.invoice_link!=='string'||!/^https:\/\/t\.me\/\$[A-Za-z0-9_-]+$/.test(result.invoice_link))throw new Error('Invalid test invoice')
      tg.openInvoice(result.invoice_link, (state)=>{
        opening.current=false
        if(!mounted.current||accountOwner()!==owner)return
        update(state==='paid'||state==='pending'?'Ожидаем подтверждение от сервера.':state==='cancelled'?'Тестовый счёт закрыт.':'Не удалось завершить тестовую оплату.',false)
        setReload(n=>n+1)
      })
    }catch{opening.current=false;update('Не удалось открыть тестовый счёт. Попробуйте ещё раз.',false)}
  }
  const payment=payState?.owner===owner?payState:null
  return <section className="nextly-pro-page" aria-label="Подписка NEXTLY PRO">
    <header className="nextly-pro-top"><button className="nextly-pro-back" onClick={onBack} aria-label={backLabel}><Icon name="close" size={22}/></button><span>NEXTLY / ПОДПИСКА</span></header>
    <section className="card nextly-pro-hero">
      <div className="nextly-pro-hero-body">
        <div className="nextly-pro-hero-copy"><span className="nextly-pro-hero-kicker"><Icon name="sparkles" size={16}/>ПЕРСОНАЛЬНЫЙ ПОДХОД</span><h1>NEXTLY <em>PRO</em></h1><p className="nextly-pro-tagline">Твой план.<br/>Твой результат.</p><p className="nextly-pro-promise">Тренировки и питание, которые подстраиваются под тебя.</p></div>
        <ProArtwork/>
      </div>
      <div className="nextly-pro-status" role="status">
        {!canEdit?<><Icon name="lock" size={17}/><span>Войди через Telegram, чтобы проверить доступ.</span></>:checking||!current?<><Icon name="clock" size={17}/><span>Проверяем подписку…</span></>:current.error?<><span>Не удалось проверить подписку.</span><button className="link" onClick={()=>setReload(n=>n+1)}>Повторить</button></>:active?<><Icon name="tick" size={17}/><span><b>Доступ активен</b><small>{expiry?`Действует до ${expiry}`:'Дата окончания не указана'}</small></span></>:<><Icon name="star" size={17}/><span>Бесплатный тариф</span></>}
      </div>
    </section>
    {active&&onContinue&&<button className="btn nextly-pro-cta" onClick={onContinue}>Задать цель</button>}
    <ProPillars/>
    {!active && <section className="card nextly-pro-plans" aria-label="Варианты подписки">
      <h2>Выбери формат</h2><p className="sub">Оба варианта предусматривают один набор возможностей.</p>
      <div className="nextly-pro-plan-grid" role="group" aria-label="Срок подписки">
        <button type="button" aria-pressed={period==='month'} onClick={()=>setPeriod('month')}><span>1 месяц</span><small>Гибкий формат</small></button>
        <button type="button" aria-pressed={period==='year'} onClick={()=>setPeriod('year')}><span>12 месяцев</span><small>Годовой тариф</small></button>
      </div>
      <button className="btn nextly-pro-cta" disabled={!canOpen||!!payment?.busy} onClick={()=>void openTestInvoice()}>{canOpen?payment?.busy?'Открываем…':`Тестовый счёт · ${offer?.stars} ★`:'Оформление пока недоступно'}</button>
      {testMode?<p className="sub">Только тестовая сеть Telegram. Разовый доступ на {period==='month'?30:365} дней, без реального списания или автопродления.</p>:<p className="sub">Цены и условия появятся после подключения оплаты. Сейчас списаний нет.</p>}
      {testMode&&payment?.text&&<p role="status" className="sub">{payment.text} <button className="link" disabled={checking||payment.busy} onClick={()=>setReload(n=>n+1)}>Обновить доступ</button></p>}
    </section>}
    {active && <section className="card nextly-pro-manage"><div className="nextly-pro-manage-head"><span className="nextly-pro-manage-icon"><Icon name="unlock" size={22}/></span><div><h2>Управление доступом</h2><p className="sub">Проверка подписки без оплаты</p></div></div><button className="nextly-pro-refresh" disabled={checking} onClick={()=>{setChecking(true);setReload(n=>n+1)}}><Icon name="repeat" size={19}/>{checking?'Проверяем доступ…':'Обновить доступ'}<Chevron dir="right"/></button><p className="nextly-pro-manage-note">Продление и оплата пока не подключены.</p></section>}
    <PlanComparison/>
    <Roadmap/>
    <p className="nextly-pro-free">Базовые возможности остаются бесплатными.</p>
  </section>
}
