import { useEffect, useState } from 'react'
import { GOALS } from './profile'
import { createProfilePoster, profileDirection, profileGoalPhoto, profileSchedule, profileGoalDate, type ProfilePosterData } from './profilePosterArt'

export default function ProfilePoster({profile:p,targets,restricted,program}:ProfilePosterData) {
  const [card,setCard]=useState<File|null>(null),[url,setUrl]=useState(''),[message,setMessage]=useState('')
  useEffect(()=>{
    let stale=false, objectUrl=''
    createProfilePoster({profile:p,targets,restricted,program}).then(file=>{if(stale)return;objectUrl=URL.createObjectURL(file);setCard(file);setUrl(objectUrl)}).catch(()=>{/* Retry on explicit action. */})
    return()=>{stale=true;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[p,targets,restricted,program])
  async function save(share:boolean){
    setMessage('')
    try{
      const file=card??await createProfilePoster({profile:p,targets,restricted,program})
      if(share&&navigator.share&&navigator.canShare?.({files:[file]})){await navigator.share({files:[file],title:'Моя цель · NEXTLY'});return}
      const link=document.createElement('a'), href=url||URL.createObjectURL(file)
      link.href=href;link.download=file.name;document.body.appendChild(link);link.click();link.remove()
      if(!url)setTimeout(()=>URL.revokeObjectURL(href),30000)
      setMessage(share?'Постер сохранён. Его можно отправить в любом чате.':'Постер сохранён как PNG.')
    }catch(e){if(!(e instanceof Error&&e.name==='AbortError'))setMessage('Не удалось сохранить постер. Попробуй ещё раз.')}
  }
  return <><article className="basic-result-poster" aria-label="Твои ориентиры">
    <div className="basic-result-hero"><img src={profileGoalPhoto(p.goal,p.sex)} alt=""/><div><span>NEXTLY / МОЯ ЦЕЛЬ</span><h2>{GOALS[p.goal]}</h2></div></div>
    <div className="basic-result-weights"><div><span>Сейчас</span><strong>{p.weight_kg.toLocaleString('ru-RU')} <small>кг</small></strong></div><div><span>Желаемый вес</span><strong>{p.target_weight_kg?.toLocaleString('ru-RU')??'—'} {p.target_weight_kg&&<small>кг</small>}</strong></div></div>
    {p.target_date&&<p className="basic-result-date">Ориентир по сроку: {profileGoalDate(p.target_date)}</p>}
    <section className="basic-result-nutrition"><span className="basic-result-label">Питание на день</span>
      {targets?<><div className="basic-result-cal"><strong>{targets.calories.toLocaleString('ru-RU')}</strong><div>ккал<span>в сутки</span></div></div><div className="basic-result-macros">{[[targets.protein,'Белки'],[targets.fat,'Жиры'],[targets.carbs,'Углеводы']].map(([n,label])=><div key={label}><strong>{n}<small> г</small></strong><span>{label}</span></div>)}</div><p>Расчётная норма, не готовый рацион</p></>:<p>Индивидуальный расчёт питания пока недоступен.</p>}
    </section>
    <section className="basic-result-activity"><span className="basic-result-label">Тренировки</span><h3>{restricted?'Готовые программы для ознакомления':profileDirection(p.goal)}</h3>{!restricted&&profileSchedule(p)&&<p className="basic-result-rhythm">{profileSchedule(p)}</p>}{program&&!restricted&&<p>Готовая программа: {program}</p>}</section>
    <footer>Твоя отправная точка, не обещание результата</footer>
  </article><div className="basic-result-share"><button type="button" className="btn btn-ghost" onClick={()=>void save(false)}>Сохранить постер</button><button type="button" className="btn btn-ghost" onClick={()=>void save(true)}>Поделиться постером</button></div>{message&&<p role="status" className="sub">{message}</p>}</>
}
