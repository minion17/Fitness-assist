import { useEffect, useState } from 'react'
import { accountOwner } from './accountCache'
import { useBack } from './back'
import { Icon, type IconName } from './icons'
import { api } from './telegram'
import { Chevron } from './ui'
import './NextlyPro.css'

type Subscription = { active: boolean; expires_at: string | null; checkout_available: boolean }
type Status = { owner: number | null; value: Subscription | null; error: boolean }
type Feature = { icon: IconName; title: string; copy: string }
const nex = '/images/nex/white/happy-still.webp'
const available: Feature[] = [
  { icon: 'dumbbell', title: 'Персональная программа', copy: 'Тренировочные циклы под твою цель, опыт, инвентарь и график.' },
  { icon: 'progress', title: 'Адаптивная прогрессия', copy: 'Подсказки по нагрузке на основе твоих подходов и результатов. Пересмотр следующего блока.' },
  { icon: 'utensils', title: 'Персональный рацион', copy: 'Меню с КБЖУ, предпочтениями и порциями на одного или семью.' },
  { icon: 'wallet', title: 'Покупки и готовка', copy: 'Список продуктов, примерная стоимость, режим готовки и замена блюд.' },
]
const planned: Feature[] = [
  { icon: 'sparkles', title: 'Умный NEX', copy: 'Персональные наблюдения и разбор результатов.' },
  { icon: 'target', title: 'Расширенные отчёты', copy: 'Связь динамики тренировок, питания, сна и привычек.' },
  { icon: 'bolt', title: 'AI-дневник питания', copy: 'Дополнительные возможности и лимиты анализа фото.' },
  { icon: 'star', title: 'Эксклюзивное оформление', copy: 'Новые облики NEX, анимации и оформление.' },
]

export function ProSettingsEntry({ onOpen }: { onOpen: () => void }) {
  return <button type="button" className="card nextly-pro-entry" aria-label="NEXTLY PRO" onClick={onOpen}>
    <span className="nextly-pro-entry-emblem"><img src={nex} alt="" /><span aria-hidden="true"><Icon name="sparkles" size={14}/></span></span>
    <span className="nextly-pro-entry-copy"><b>NEXTLY <em>PRO</em></b><small>Твой персональный путь к цели</small></span><Chevron dir="right"/>
  </button>
}

function FeatureList({ features, label, future=false }: { features: Feature[]; label: string; future?: boolean }) {
  return <section className={'nextly-pro-features card'+(future?' nextly-pro-future':'')} aria-label={label}>
    <h2>{label}</h2>
    {features.map(f=><div className="nextly-pro-feature" key={f.title}>
      <span className="nextly-pro-icon"><Icon name={f.icon} size={21}/></span>
      <div><h3>{f.title}</h3><p>{f.copy}</p></div>
      {!future && <Icon name="tick" size={17}/>}
    </div>)}
  </section>
}

export default function NextlyPro({ canEdit, onBack }: { canEdit: boolean; onBack: () => void }) {
  const owner=accountOwner()
  const [status,setStatus]=useState<Status|null>(null)
  const [reload,setReload]=useState(0)
  const [period,setPeriod]=useState<'month'|'year'>('month')
  useBack(onBack)
  useEffect(()=>{window.scrollTo(0,0)},[])
  useEffect(()=>{
    let stale=false
    if(!canEdit)return
    setStatus(null)
    void api<Subscription>('/api/subscription').then(value=>{
      if(stale||accountOwner()!==owner)return
      if(!value||typeof value.active!=='boolean'||typeof value.checkout_available!=='boolean'||(value.expires_at!==null&&(typeof value.expires_at!=='string'||!Number.isFinite(Date.parse(value.expires_at)))))throw new Error('Invalid subscription status')
      setStatus({owner,value,error:false})
    }).catch(()=>{if(!stale&&accountOwner()===owner)setStatus({owner,value:null,error:true})})
    return ()=>{stale=true}
  },[canEdit,owner,reload])
  const current=canEdit&&status?.owner===owner?status:null
  const active=current?.value?.active===true
  const expiry=active&&current?.value?.expires_at?new Intl.DateTimeFormat('ru-RU',{dateStyle:'long'}).format(new Date(current.value.expires_at)):null
  return <section className="nextly-pro-page" aria-label="Подписка NEXTLY PRO">
    <header className="nextly-pro-top"><button className="nextly-pro-back" onClick={onBack} aria-label="Назад в настройки"><Icon name="close" size={22}/></button><span>NEXTLY / ПОДПИСКА</span></header>
    <section className="card nextly-pro-hero">
      <div className="nextly-pro-art" aria-hidden="true"><i/><i/><i/><i/><i/><i/><img src={nex} alt=""/><span className="nextly-pro-art-label">PRO</span></div>
      <h1>NEXTLY <em>PRO</em></h1>
      <p className="nextly-pro-tagline">Твой персональный путь к цели</p>
      <p className="nextly-pro-promise">Не просто записывай результаты.<br/>Понимай, что делать дальше.</p>
      <div className="nextly-pro-status" role="status">
        {!canEdit?<><Icon name="lock" size={17}/><span>Войди через Telegram, чтобы проверить доступ.</span></>:!current?<><Icon name="clock" size={17}/><span>Проверяем подписку…</span></>:current.error?<><span>Не удалось проверить подписку.</span><button className="link" onClick={()=>setReload(n=>n+1)}>Повторить</button></>:active?<><Icon name="tick" size={17}/><span><b>Доступ активен</b><small>{expiry?`Действует до ${expiry}`:'Дата окончания не указана'}</small></span></>:<><Icon name="star" size={17}/><span>Бесплатный тариф</span></>}
      </div>
    </section>
    <FeatureList features={available} label="Что входит в PRO"/>
    <FeatureList features={planned} label="В планах" future/>
    {!active && <section className="card nextly-pro-plans" aria-label="Варианты подписки">
      <h2>Выбери формат</h2><p className="sub">Оба варианта предусматривают один набор возможностей.</p>
      <div className="nextly-pro-plan-grid" role="group" aria-label="Срок подписки">
        <button type="button" aria-pressed={period==='month'} onClick={()=>setPeriod('month')}><span>1 месяц</span><small>Гибкий формат</small></button>
        <button type="button" aria-pressed={period==='year'} onClick={()=>setPeriod('year')}><span>12 месяцев</span><small>Годовой тариф</small></button>
      </div>
      <button className="btn nextly-pro-cta" disabled>Оформление пока недоступно</button>
      <p className="sub">Цены и условия появятся после подключения оплаты. Сейчас списаний нет.</p>
    </section>}
    {active && <section className="card nextly-pro-manage"><h2>Управление подпиской</h2><p className="sub">Оплата и управление продлением пока не подключены.</p><button className="btn btn-ghost" onClick={()=>setReload(n=>n+1)}>Обновить статус</button></section>}
    <p className="nextly-pro-free">Базовый дневник, привычки, готовые программы и книга рецептов остаются доступны бесплатно.</p>
  </section>
}
