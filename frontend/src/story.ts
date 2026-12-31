// Telegram Stories (Bot API 7.8+): explicit share action, never pre-generate personal media URLs.
import { api, apiBlob, postJson, tg, tgUser } from './telegram'
import { accountOwner } from './accountCache'

export type WeekStory = { kind:'week'; week_end?:string; motion?:boolean; skin?:'original'|'lime'|'black'; theme?:'dark'|'green'|'light' }
export type MonthStory = {kind:'wrap'; month:string; skin?:WeekStory['skin']; theme?:WeekStory['theme']}
type StoryBody = WeekStory | {kind:'month'} | MonthStory | {kind:'duel';duel_id:number}
type Media = {url:string; text:string; link:string|null; format?:'png'|'mp4'}

export const canStory = () => Boolean(tg?.shareToStory && tg.isVersionAtLeast?.('7.8') && location.protocol==='https:')
const canNativeSave = () => Boolean(tg?.downloadFile && tg.isVersionAtLeast?.('8.0') && location.protocol==='https:')

export function publicMediaUrl(path:string,base=window.location.href) {
  const url=new URL(path,base)
  if(url.protocol!=='https:' || url.origin!==new URL(base).origin) throw new Error('Для историй нужен защищённый HTTPS-адрес.')
  return url.href
}
export function storyParams(r:Media,premium:boolean) {
  const link=r.link&&/^https:\/\/t\.me\/[A-Za-z0-9_]+(?:\?start=[A-Za-z0-9_]+)?$/.test(r.link)?r.link:null
  return {text:r.text.slice(0,premium?2048:200),...(premium&&link?{widget_link:{url:link,name:'Nextly'}}:{})}
}
async function issue(body:StoryBody) {
  const owner=accountOwner()
  const r=await api<Media>('/api/story',postJson(body))
  if(!r||owner===null||accountOwner()!==owner) throw new Error('Нет связи или аккаунт изменился.')
  return r
}
export async function shareStory(body:StoryBody) {
  if(!canStory()||!tg?.shareToStory) throw new Error('Истории недоступны в этом клиенте Telegram.')
  const r=await issue(body)
  tg.shareToStory(publicMediaUrl(r.url),storyParams(r,Boolean(tgUser?.is_premium)))
  // The editor was opened; only the person decides whether to publish.
  return r.format??'png'
}
export const saveWeekStory = (body:WeekStory) => savePoster(body,'week')
export const saveMonthStory = (body:MonthStory) => savePoster(body,'month')
async function savePoster(body:WeekStory|MonthStory,kind:'week'|'month') {
  if(canNativeSave()&&tg?.downloadFile) {
    const r=await issue(body)
    const format=r.format??'png'
    const url=new URL(publicMediaUrl(r.url));url.searchParams.set('download','true')
    tg.downloadFile({url:url.href,file_name:`nextly-${kind}.${format}`})
    return format
  }
  // Browser fallback downloads via the signed API; no public token is issued.
  const owner=accountOwner()
  const params=new URLSearchParams()
  for(const [key,val] of Object.entries(body)) if(key!=='kind'&&val!==undefined)params.set(key,String(val))
  const blob=await apiBlob('/api/story/'+kind+'-download?'+params)
  if(!blob||owner===null||accountOwner()!==owner) throw new Error('Не получилось подготовить файл.')
  const format=blob.type==='video/mp4'?'mp4':blob.type==='image/png'?'png':null
  if(!format)throw new Error('Сервер вернул неподдерживаемый файл.')
  const url=URL.createObjectURL(blob)
  const a=document.createElement('a');a.href=url;a.download=`nextly-${kind}.${format}`
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000)
  return format
}
