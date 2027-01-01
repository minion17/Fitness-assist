import {accountKey,accountOwner,readPrivate,writePrivate,removePrivate} from './accountCache'

export type Mode='standard'|'gentle'
export type Resume={version:string;courseId:string;mode:Mode;kind:'lesson'|'practice'|'exam'|'guide';id:string;scroll?:number;readingRevision?:string}
type DraftScope={version:string;courseId:string;mode:Mode;kind:'practice'|'review'|'exam';id:string}
type Draft={scope:DraftScope;answers:Record<string,string>}
type Question={id:string;options:{id:string}[]}
const MODE='fa.academy.mode', RESUME='fa.academy.resume', DRAFT='fa.academy.draft'

const owns=(owner:number|null)=>owner!==null&&accountOwner()===owner
export function preferredMode(courseId:string,owner:number|null):Mode{
 return courseId==='nutrition'&&owns(owner)&&readPrivate<unknown>(MODE,null,owner)==='gentle'?'gentle':'standard'
}
export function saveMode(mode:Mode,owner:number|null){
 if(owns(owner))writePrivate(MODE,mode,owner)
}
export function getResume(owner:number|null,version:string):Resume|null{
 if(!owns(owner))return null
 const x=readPrivate<Resume|null>(RESUME,null,owner)
 if(!x||x.version!==version||typeof x.courseId!=='string'||typeof x.id!=='string'||!['lesson','practice','exam','guide'].includes(x.kind)||!['standard','gentle'].includes(x.mode))return null
 return x
}
export function saveResume(owner:number|null,value:Resume){
 if(owns(owner))writePrivate(RESUME,value,owner)
}
export function clearResume(owner:number|null,version:string,courseId:string,id:string){
 const x=getResume(owner,version)
 if(x?.courseId===courseId&&x.id===id)removePrivate(RESUME,owner)
}
function sameScope(a:DraftScope,b:DraftScope){
 return a.version===b.version&&a.courseId===b.courseId&&a.mode===b.mode&&a.kind===b.kind&&a.id===b.id
}
function draftKey(owner:number|null){return owns(owner)?accountKey(DRAFT,owner):null}
function validAnswers(a:unknown,questions:Question[]):Record<string,string>{
 if(!a||typeof a!=='object')return {}
 const entries=a as Record<string,unknown>
 return Object.fromEntries(questions.flatMap(q=>typeof entries[q.id]==='string'&&q.options.some(o=>o.id===entries[q.id])?[[q.id,entries[q.id] as string]]:[]))
}
// Drafts are browser-tab/session hints, not progress or a grade. Only the server's exact
// returned question/option IDs are restored; different attempt/version/mode never matches.
export function restoreDraft(owner:number|null,scope:DraftScope,questions:Question[]):Record<string,string>{
 const key=draftKey(owner);if(!key)return {}
 try{
  const d=JSON.parse(sessionStorage.getItem(key)||'null') as Draft|null
  return d?.scope&&sameScope(d.scope,scope)?validAnswers(d.answers,questions):{}
 }catch{return {}}
}
export function writeDraft(owner:number|null,scope:DraftScope,questions:Question[],answers:Record<string,string>){
 const key=draftKey(owner);if(!key)return
 try{sessionStorage.setItem(key,JSON.stringify({scope,answers:validAnswers(answers,questions)}))}catch{}
}
export function clearDraft(owner:number|null,scope:DraftScope){
 const key=draftKey(owner);if(!key)return
 try{const d=JSON.parse(sessionStorage.getItem(key)||'null') as Draft|null;if(d?.scope&&sameScope(d.scope,scope))sessionStorage.removeItem(key)}catch{}
}
