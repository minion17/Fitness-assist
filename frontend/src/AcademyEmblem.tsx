import {useId} from 'react'

export type AcademyIcon='plate'|'heart'|'move'|'digest'|'protein'|'fat'|'carb'|'weight'|'moon'|'sun'|'repeat'|'clock'|'fuel'|'person'|'award-training'|'award-recovery'|'award-nutrition'|'award-academy'

/** A small family of sculpted, theme-coloured emblems. Geometry is original,
 * with a shared light source, rim, and one restrained accent; no bitmap or emoji. */
export default function AcademyEmblem({name}:{name:AcademyIcon}){
 const award=name.startsWith('award-')
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,'')
 const face='url(#a-face-'+id+')',edge='url(#a-edge-'+id+')'
 const stroke={stroke:'currentColor',strokeWidth:1.4,strokeLinejoin:'round' as const,strokeLinecap:'round' as const}
 return <svg className={'academy-emblem academy-emblem--'+name} viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
  <defs>
   <linearGradient id={'a-face-'+id} x1="12%" y1="0%" x2="87%" y2="100%">
    <stop stopColor="color-mix(in srgb, currentColor 42%, white)"/><stop offset=".44" stopColor="currentColor"/><stop offset="1" stopColor="color-mix(in srgb, currentColor 65%, black)"/>
   </linearGradient>
   <linearGradient id={'a-edge-'+id} x1="0%" y1="0%" x2="100%" y2="100%">
    <stop stopColor="color-mix(in srgb, currentColor 65%, white)"/><stop offset="1" stopColor="color-mix(in srgb, currentColor 45%, black)"/>
   </linearGradient>
   {award&&<linearGradient id={'a-metal-'+id} x1="20%" y1="0%" x2="90%" y2="100%"><stop stopColor="#fff5d8"/><stop offset=".2" stopColor="#b6a36f"/><stop offset=".42" stopColor="#f4e3b1"/><stop offset=".68" stopColor="#705b36"/><stop offset="1" stopColor="#dac991"/></linearGradient>}
  </defs>
  {award&&<g>
   <path d="M22 44 14 62 25 57 32 63 35 46M42 44 50 62 39 57 32 63 29 46" fill={edge} stroke="#8c7c53" strokeWidth="1"/>
   <path d="m32 3 10 5 11 2 3 11 6 11-6 10-3 11-11 2-10 5-10-5-11-2-3-11-6-10 6-11 3-11 11-2Z" fill={'url(#a-metal-'+id+')'} stroke="#605232" strokeWidth="1.2"/>
   <circle cx="32" cy="31" r="23" fill={edge} stroke="#41391e" strokeWidth="1.3"/><circle cx="32" cy="30" r="20" fill={face} stroke="#fff4d1" strokeOpacity=".8" strokeWidth="1.4"/>
   <circle cx="32" cy="30" r="16" stroke="#fff" strokeWidth=".7" strokeOpacity=".32" fill="none" strokeDasharray="1 3"/>
   <path d="M15 22a19 19 0 0 1 17-11" stroke="#fff" strokeOpacity=".82" strokeWidth="1.8" strokeLinecap="round" fill="none"/>
   <g stroke="#fff9e6" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    {name==='award-training'&&<><path d="M20 33l24-10M21 27l5 12m-9-10 5 12m16-24 5 12m1-14 5 12"/><path d="m27 22 5-6 4 2" strokeWidth="1.5"/></>}
    {name==='award-recovery'&&<><path d="M22 32a12 12 0 0 0 18 12 13 13 0 0 1-8-24 12 12 0 0 0-10 12Z" fill="#fff9e6" stroke="none"/><path d="M42 17v8m-4-4h8m-5 12 5 0" strokeWidth="1.8"/></>}
    {name==='award-nutrition'&&<><circle cx="32" cy="31" r="11"/><path d="M32 20v11l9 7M32 31l-9 7M17 22v17m30-17v17" strokeWidth="1.6"/></>}
    {name==='award-academy'&&<><path d="M32 24c-4-4-8-4-13-3v18c5-1 9 0 13 3 4-3 8-4 13-3V21c-5-1-9-1-13 3v18"/><path d="M24 28l4 2m8 0 4-2"/></>}
   </g>
   <g fill="#fff9e6" opacity=".85"><circle cx="13" cy="30" r="1.6"/><circle cx="51" cy="30" r="1.6"/></g><path d="m32 46 2 3-2 3-2-3Z" fill="#fff9e6"/>
  </g>}
  {name==='weight'&&<g className="emblem-motion emblem-lift" transform="rotate(-29 32 32)">
   <rect x="14" y="28" width="36" height="8" rx="4" fill={edge} {...stroke}/>
   <path d="M25 29H39" stroke="#fff" opacity=".7" strokeWidth="1.5" strokeLinecap="round"/>
   <rect x="8" y="21" width="10" height="22" rx="4" fill={edge} {...stroke}/>
   <rect x="14" y="12" width="12" height="40" rx="5" fill={face} {...stroke}/><path d="M15 21h10m-10 22h10" stroke="#fff" strokeOpacity=".38" strokeWidth="1.5"/><path d="M12 26v12" stroke="#fff" strokeOpacity=".5" strokeWidth="1.5"/>
   <path d="M18 17V45" stroke="#fff" strokeOpacity=".52" strokeWidth="2.5" strokeLinecap="round"/>
   <rect x="46" y="21" width="10" height="22" rx="4" fill={edge} {...stroke}/>
   <rect x="38" y="12" width="12" height="40" rx="5" fill={face} {...stroke}/><path d="M39 21h10m-10 22h10" stroke="#fff" strokeOpacity=".38" strokeWidth="1.5"/><path d="M52 26v12" stroke="#fff" strokeOpacity=".5" strokeWidth="1.5"/>
   <path d="M42 17V45" stroke="#fff" strokeOpacity=".52" strokeWidth="2.5" strokeLinecap="round"/>
  </g>}
  {name==='move'&&<g>
   <path d="M8 43a24 24 0 1 1 48 0l-9 5H17Z" fill={edge} {...stroke}/>
   <path d="M13 41a19 19 0 0 1 38 0" fill="none" stroke="#fff" strokeOpacity=".62" strokeWidth="3" strokeLinecap="round"/>
   <path d="M17 34l4 2m2-12 3 4m6-11v5m9 2-3 4m9 6-4 2" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="2" strokeLinecap="round"/>
   <g className="emblem-motion emblem-needle"><path d="M29 41 45 24 36 45Z" fill="#fff" opacity=".95"/><circle cx="32" cy="42" r="4.5" fill={face} stroke="#fff" strokeWidth="1.1"/></g>
   <path d="M19 49h26" stroke="#fff" opacity=".38" strokeWidth="2" strokeLinecap="round"/>
  </g>}
  {name==='heart'&&<g>
   <path d="M32 5 53 14V31c0 14-10 22-21 28C21 53 11 45 11 31V14Z" fill={edge} {...stroke}/>
   <path d="M32 10 48 17V31c0 11-7 18-16 23-9-5-16-12-16-23V17Z" fill={face}/>
   <path d="M32 42 21 31c-7-8 4-14 11-6 7-8 18-2 11 6Z" fill="#fff" opacity=".96"/><path d="M19 18 32 12 45 18M16 40l4 7 12 8 12-8 4-7" fill="none" stroke="#fff" strokeOpacity=".38" strokeWidth="1.4" strokeLinecap="round"/>
   <path className="emblem-motion emblem-pulse" d="M18 33H26L29 27 34 38 38 31H46" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
   <path d="M16 17 32 10" stroke="#fff" opacity=".46" strokeWidth="2" strokeLinecap="round"/>
  </g>}
  {name==='plate'&&<g className="emblem-motion emblem-pop">
   <ellipse cx="32" cy="36" rx="25" ry="20" fill={edge} {...stroke}/>
   <ellipse cx="32" cy="31" rx="25" ry="20" fill={face} {...stroke}/>
   <ellipse cx="32" cy="31" rx="18" ry="13" fill="color-mix(in srgb,currentColor 25%,white)" stroke="#fff" strokeOpacity=".6" strokeWidth="1.2"/>
   <path d="M32 18v13l14 9M32 31l-13 9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"/>
   <path d="M11 25c5-8 12-12 21-13" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round"/>
  </g>}
  {name==='protein'&&<g className="emblem-motion emblem-pop" {...stroke}><path d="M18 19 32 10 47 19 47 36 32 45 18 36Z" fill="none" strokeWidth="4"/><path d="M18 36 9 48m38-12 8 12M32 45v10" fill="none" strokeWidth="3"/>{[[18,19],[32,10],[47,19],[47,36],[32,45],[18,36],[9,48],[55,48],[32,55]].map(([x,y],i)=><circle key={i} cx={x} cy={y} r={i<6?'6.2':'4.2'} fill={face}/>)}<circle cx="32" cy="28" r="6" fill={edge}/><path d="M30 25l3-1" stroke="#fff" strokeWidth="2"/></g>}
  {name==='fat'&&<g className="emblem-motion emblem-pop"><path d="M32 6C23 20 13 31 13 41a19 19 0 0 0 38 0C51 31 41 20 32 6Z" fill={face} {...stroke}/><path d="M24 35c-6 8-2 15 5 16" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".65" fill="none"/><path d="M43 29c4 6 5 10 5 14" stroke="#fff" strokeOpacity=".2" fill="none" strokeWidth="2"/></g>}
  {name==='fuel'&&<g className="emblem-motion emblem-pop"><path d="M22 7C14 20 7 29 7 39a15 15 0 1 0 30 0c0-10-7-19-15-32Z" fill={face} {...stroke}/><path d="M15 36c-3 6 0 10 4 12" stroke="#fff" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity=".7"/><path d="M45 57V19" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/><path d="M45 30C35 30 32 23 33 15c9 1 12 7 12 15Zm0 11c10-1 13-8 12-16-9 1-12 7-12 16Zm0 10c-10-1-13-8-12-16 9 1 12 7 12 16Z" fill={edge} {...stroke}/></g>}
  {name==='carb'&&<g className="emblem-motion emblem-pop"><path d="M32 58V10" stroke="currentColor" strokeWidth="3.5" fill="none" strokeLinecap="round"/><path d="M32 27c-13 0-18-8-17-18 11 0 17 8 17 18Zm0 10c13-1 18-9 17-19-11 0-17 9-17 19Zm0 12c-13-1-18-9-17-19 11 0 17 9 17 19Zm0 7c13-1 18-7 17-17-11 0-17 7-17 17Z" fill={face} {...stroke}/><path d="M32 19c-6-6-5-13 0-18 5 5 6 12 0 18Z" fill={edge}/></g>}
  {name==='moon'&&<g className="emblem-motion emblem-pop"><path d="M37 8a25 25 0 1 0 20 38C36 49 23 28 37 8Z" fill={face} {...stroke}/><path d="M20 14C8 24 9 43 21 51" stroke="#fff" strokeOpacity=".62" strokeWidth="2.6" strokeLinecap="round" fill="none"/><path d="m48 8 2.5 6.5L57 17l-6.5 2.5L48 26l-2.5-6.5L39 17l6.5-2.5Z" fill={edge}/><circle cx="58" cy="31" r="2.2" fill="currentColor"/></g>}
  {name==='sun'&&<g className="emblem-motion emblem-pop"><g stroke="currentColor" strokeWidth="3.5" strokeLinecap="round"><path d="M32 4v7m0 42v7M4 32h7m42 0h7M12 12l5 5m30 30 5 5M52 12l-5 5M17 47l-5 5"/></g><circle cx="32" cy="32" r="18" fill={face} {...stroke}/><path d="M21 29a12 12 0 0 1 12-10" stroke="#fff" strokeOpacity=".65" strokeWidth="3" fill="none" strokeLinecap="round"/></g>}
  {name==='repeat'&&<g className="emblem-motion emblem-turn"><path d="M10 29a23 23 0 0 1 40-12l5-7v19H36l8-5A15 15 0 0 0 18 30Z" fill={face} {...stroke}/><path d="M54 35a23 23 0 0 1-40 12l-5 7V35h19l-8 5a15 15 0 0 0 26-6Z" fill={edge} {...stroke}/><path d="M15 25a20 20 0 0 1 22-14M49 39a20 20 0 0 1-22 14" stroke="#fff" strokeOpacity=".5" strokeWidth="1.7" fill="none" strokeLinecap="round"/></g>}
  {name==='clock'&&<g className="emblem-motion emblem-pop"><circle cx="32" cy="32" r="25" fill={face} {...stroke}/><circle cx="32" cy="32" r="19" fill={edge}/><path d="M32 17v15l11 6" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" fill="none"/><circle cx="32" cy="32" r="3" fill="#fff"/><path d="M15 25a18 18 0 0 1 12-13" stroke="#fff" strokeOpacity=".6" strokeWidth="2.5" fill="none" strokeLinecap="round"/></g>}
  {name==='person'&&<g className="emblem-motion emblem-pop"><circle cx="32" cy="15" r="9" fill={face} {...stroke}/><path d="M18 31c2-7 7-10 14-10s12 3 14 10l6 17-9 3-5-14v20H26V37l-5 14-9-3Z" fill={edge} {...stroke}/><path d="M32 27v23M21 32l11-4 11 4" fill="none" stroke="#fff" strokeOpacity=".65" strokeWidth="2.5" strokeLinecap="round"/></g>}
  {name==='digest'&&<g className="emblem-motion emblem-pop"><path d="M26 6h10v14c5-2 9 1 12 7 10-5 15 5 9 17-6 12-22 15-33 8-7-5-9-14-4-21l6-7Z" fill={face} {...stroke}/><path d="M27 43c6 6 17 4 22-2" stroke="#fff" strokeOpacity=".7" strokeWidth="2.7" strokeLinecap="round" fill="none"/></g>}
 </svg>
}
