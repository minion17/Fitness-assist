import {useEffect,useRef,useState} from 'react'
import {mascotImage,readMascotSkin} from './mascotSkins'
export type MovementMedia={kind:'video';src:string;poster:string}|{kind:'frames';frames:readonly [string,string,...string[]];holdMs?:number}
/** Only exact, coach-approved movement keys belong here. No nearest-match art. */
export const MOVEMENT_MEDIA:Readonly<Record<string,MovementMedia>>={}
export default function MovementMediaStage({assetKey,name,running=false,media=MOVEMENT_MEDIA[assetKey]}:{assetKey:string;name:string;running?:boolean;media?:MovementMedia}){
 const [manual,setManual]=useState(false),[index,setIndex]=useState(0),[failed,setFailed]=useState(false)
 const [reduced,setReduced]=useState(()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false)
 const video=useRef<HTMLVideoElement>(null)
 useEffect(()=>{setIndex(0);setManual(false);setFailed(false)},[assetKey,media])
 useEffect(()=>{const q=window.matchMedia?.('(prefers-reduced-motion: reduce)');if(!q)return;const f=()=>setReduced(q.matches);q.addEventListener?.('change',f);return()=>q.removeEventListener?.('change',f)},[])
 const active=(running||manual)&&!reduced
 useEffect(()=>{if(!active||media?.kind!=='frames'||failed)return;const t=window.setInterval(()=>setIndex(i=>(i+1)%media.frames.length),media.holdMs??950);return()=>window.clearInterval(t)},[active,media,failed])
 useEffect(()=>{const v=video.current;if(!v)return;if(active&&!document.hidden)v.play().catch(()=>{});else v.pause()},[active,failed,media])
 useEffect(()=>{const hide=()=>{if(document.hidden){setManual(false);video.current?.pause()}};document.addEventListener('visibilitychange',hide);return()=>document.removeEventListener('visibilitychange',hide)},[])
 return <div className="movement-media-stage" data-asset-key={assetKey} data-media-status={!media||failed?'pending':'available'}>
  {media&&!failed?media.kind==='video'?reduced?<img src={media.poster} alt={name} onError={()=>setFailed(true)}/>:<video ref={video} src={media.src} poster={media.poster} muted playsInline loop preload="none" aria-label={name} onError={()=>setFailed(true)}/>:<img src={media.frames[reduced?0:index]} alt={name} onError={()=>setFailed(true)}/>:<><div className="movement-media-grid" aria-hidden="true"/><img className="movement-media-fallback" src={mascotImage(readMascotSkin(),'calm')} alt=""/><div className="movement-media-caption"><span>ТЕХНИКА ДВИЖЕНИЯ</span><b>Демонстрация готовится</b><small>Пока ориентируйся на инструкцию ниже.</small></div></>}
  {media&&!failed&&!reduced&&!running&&<button type="button" className="movement-media-play" onClick={()=>setManual(!manual)}>{manual?'Пауза демонстрации':'Посмотреть демонстрацию'}</button>}
 </div>
}
