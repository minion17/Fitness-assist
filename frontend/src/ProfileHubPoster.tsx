import type {ReactNode} from 'react'
import type {Achievement} from './Progress'
import type {EconomyState} from './Economy'
import AchievementBadge from './AchievementBadge'
import DiamondGem from './DiamondGem'
import {Icon,type IconName} from './icons'
import {mascotImage,readMascotSkin,type MascotEmotion} from './mascotSkins'
import './ProfileHubPoster.css'

export type ProfileHubPosterProps={
 displayName:ReactNode; username?:string; synced?:string; avatar:ReactNode; mascot:ReactNode
 economy:EconomyState; awards:Achievement[]; onRewards:()=>void; onAcademy?:()=>void
 onData:()=>void; hasData:boolean; onSettings:()=>void; onAwards?:()=>void
}
const fmt=(n:number)=>n.toLocaleString('ru-RU')
function Tile({kind,title,accent,name,icon,onClick,pose}:{kind:string;title:string;accent?:string;name:string;icon:IconName;onClick:()=>void;pose:MascotEmotion}){
 return <button type="button" className={'profile-poster-tile profile-poster-tile--'+kind} aria-label={name} onClick={onClick}>
  <span className="profile-poster-tile-art" aria-hidden="true"><img alt="" src={mascotImage(readMascotSkin(),pose)}/></span>
  <span className="profile-poster-tile-symbol" aria-hidden="true"><Icon name={icon} size={22}/></span>
  <span className="profile-poster-tile-title">{title}{accent&&<em>{accent}</em>}</span>
  <span className="profile-poster-arrow" aria-hidden="true">↗</span>
 </button>
}
export default function ProfileHubPoster({displayName,username,synced,avatar,mascot,economy,awards,onRewards,onAcademy,onData,hasData,onSettings,onAwards}:ProfileHubPosterProps){
 const earned=awards.filter(a=>!!a.unlocked_at)
 const showcase=[...earned].sort((a,b)=>(b.unlocked_at??'').localeCompare(a.unlocked_at??'')).slice(0,3)
 const max=Math.max(1,economy.level_xp_needed),value=Math.max(0,Math.min(max,economy.level_xp))
 const awardContent=<><span className="profile-poster-award-copy"><Icon name="trophy" size={19}/><strong>{earned.length} <small>из {awards.length}</small></strong><span>наград</span></span>
  {!!showcase.length&&<span className="profile-poster-showcase" aria-label="Последние полученные награды">{showcase.map(a=><span className="profile-poster-medal" key={a.code} title={a.title} aria-label={a.title} role="img"><AchievementBadge code={a.code} fallback={a.icon}/></span>)}</span>}
  {onAwards&&<span className="profile-poster-award-arrow" aria-hidden="true">↗</span>}</>
 return <section className="profile-poster-screen" aria-label="Профиль NEXTLY">
  <header className="profile-poster-hero">
   <div className="profile-poster-identity">
    <div className="profile-poster-avatar">{avatar}</div>
    <div className="profile-poster-name"><span className="profile-poster-kicker">NEXTLY / ПРОФИЛЬ</span><h1>{displayName}</h1>{username&&<div className="profile-poster-username">@{username.replace(/^@/,'')}</div>}</div>
    <div className="profile-poster-mascot">{mascot}</div>
   </div>
   {!!synced&&<p className="profile-poster-synced">{synced}</p>}
   <div className="profile-poster-economy">
    <div className="profile-poster-level">
      <div className="profile-poster-stat"><span className="profile-poster-stat-label">Уровень</span><strong>{fmt(economy.level)}</strong></div>
      <div className="profile-poster-stat"><span className="profile-poster-stat-label">Опыт</span><strong>{fmt(economy.xp)} XP</strong></div>
    </div>
    <button className="profile-poster-diamond profile-poster-stat" type="button" onClick={onRewards} aria-label={'Доступно '+fmt(economy.available)+' алмазов. Открыть награды'}><span className="profile-poster-stat-label">Баланс</span><span className="profile-poster-balance"><DiamondGem size={27}/><strong>{fmt(economy.available)}</strong></span></button>
   </div>
   <div className="profile-poster-progress">
    <div><span>До следующего уровня</span><b>{fmt(economy.level_xp)} / {fmt(economy.level_xp_needed)} XP</b></div>
    <div className="profile-poster-track" role="progressbar" aria-label="Опыт до следующего уровня" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><i style={{width:100*value/max+'%'}}/></div>
   </div>
   {onAwards?<button type="button" className="profile-poster-award-row" aria-label={`Витрина наград: ${earned.length} из ${awards.length} получено`} onClick={onAwards}>{awardContent}</button>:<div className="profile-poster-award-row">{awardContent}</div>}
  </header>
  <nav className="profile-poster-grid" aria-label="Разделы профиля">
   {onAcademy&&<Tile kind="academy" title="Академия" accent="NEX" name="Академия NEX" icon="book" pose="thinking" onClick={onAcademy}/>}
   <Tile kind="rewards" title="Награды" accent="и развитие" name="Награды и развитие" icon="trophy" pose="celebrate" onClick={onRewards}/>
   <Tile kind="data" title={hasData?'Мои':'Заполнить'} accent={hasData?'данные':'анкету'} name={hasData?'Мои данные':'Заполнить анкету'} icon="profile" pose="happy" onClick={onData}/>
   <Tile kind="settings" title="Настройки" name="Настройки" icon="settings" pose="calm" onClick={onSettings}/>
  </nav>
 </section>
}
