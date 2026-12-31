import { Mascot } from './Mascot'
import { useEffect, useState } from 'react'
import { api } from './telegram'
import { useBack } from './back'
import { Chevron } from './ui'
import { Icon, type IconName } from './icons'
import { plural } from './plural'
import { Offline } from './NexNote'

type FaqData = { has_profile?: boolean; topics: { id: string; title: string }[]; items: { id: number; topic: string; q: string; a: string; src?: string; src_url?: string; mine?: string | null }[] }

const icons: Record<string, IconName> = {
  scale: 'target', real: 'utensils', myth: 'flame', gym: 'dumbbell',
  pause: 'leaf', energy: 'moon', head: 'heart', inside: 'sparkles',
  home: 'wallet', women: 'star', change_habits: 'leaf',
}
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').trim()
const topicTitle = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, '')
const countQuestions = (n: number) => `${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')}`

function Question({ item, number, initialOpen=false }: { item: FaqData['items'][number]; number: number; initialOpen?:boolean }) {
  const [open, setOpen] = useState(initialOpen)
  const [lead, ...lines] = item.a.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z])/u)
  return (
    <li className={open ? 'open' : undefined}>
      <button className="faq-q" aria-expanded={open} onClick={() => setOpen(!open)}>
        <em aria-hidden="true">{String(number).padStart(2, '0')}</em>
        <span>{item.q}</span><Chevron />
      </button>
      {open && <div className="faq-a"><p>{lead}</p>
        {item.mine && <div className="faq-mine"><b>Для тебя</b>{item.mine}</div>}
        {lines.map((line, i) => <p key={i}>{line}</p>)}
        {item.src && <small className="faq-src">Источник: {item.src_url?.startsWith('https://') ? <a href={item.src_url} target="_blank" rel="noopener noreferrer" style={{color:'inherit',textDecoration:'underline'}}>{item.src}</a> : item.src}</small>}</div>}
    </li>
  )
}

function FaqContent({ data, initialTopic = '', initialQuestionId, onNavigate }: { data: FaqData; initialTopic?: string; initialQuestionId?:number; onNavigate?:()=>void }) {
  const [topic, setTopic] = useState(initialTopic)
  const [focusedQuestion,setFocusedQuestion]=useState(initialQuestionId)
  const [query, setQuery] = useState('')
  const q = norm(query)
  const selected = data.topics.find(t => t.id === topic)
  const browsing = !topic && !q
  const items = data.items.filter(i => (!selected || i.topic === topic) && (!q || norm(i.q + ' ' + i.a).includes(q)))
  if(focusedQuestion!=null)items.sort((a,b)=>Number(b.id===focusedQuestion)-Number(a.id===focusedQuestion))
  const choose = (id: string) => { setFocusedQuestion(undefined); setTopic(id); setQuery(''); if(onNavigate)onNavigate();else window.scrollTo(0,0) }
  return (
    <>
      <div className="faq-search">
        <Icon name="search" size={19} />
        <input type="search" aria-label="Поиск по вопросам" placeholder={selected ? 'Поиск в теме' : 'Поиск по всем темам'} value={query}
          onChange={e => { setFocusedQuestion(undefined);setQuery(e.target.value) }} />
        {query && <button aria-label="Очистить поиск" onClick={() => { setQuery('') }}><Icon name="close" size={18} /></button>}
      </div>
      <div className="faq-nav">
        {browsing ? <><h3>Выбери тему</h3><button className="link" onClick={() => choose('all')}>Все вопросы <Chevron dir="right" /></button></>
          : <><button className="link" onClick={() => choose('')}><Chevron dir="left" /> Все темы</button>
            <span className="sub" role="status">{countQuestions(items.length)}</span></>}
      </div>
      <div className="faq-scroll" key={topic + ':' + q}>
        {browsing ? (
          <div className="faq-topics" role="group" aria-label="Темы">
            {data.topics.map(t => {
              const title = topicTitle(t.title)
              return <button key={t.id} aria-label={title} onClick={() => choose(t.id)}>
                <Icon name={icons[t.id] ?? 'book'} size={21} />
                <small>{countQuestions(data.items.filter(i => i.topic === t.id).length)}</small>
                <b>{title}</b>
              </button>
            })}
          </div>
        ) : <>
          <h3>{selected ? topicTitle(selected.title) : q ? 'Результаты поиска' : 'Все вопросы'}</h3>
          <ul className="faq-list">
            {items.map((item, index) => <Question key={item.id} item={item} number={index + 1} initialOpen={item.id===focusedQuestion} />)}
          </ul>
          {!items.length && <div className="faq-empty">
            <p>🔎 Ничего не нашлось. Попробуй другое слово.</p>
            {selected && <button className="link" onClick={() => setTopic('')}>Искать во всех темах</button>}
          </div>}
        </>}
        {data.has_profile === false && <p className="sub">Заполни анкету в профиле, и в ответах появятся твои цифры.</p>}
        <p className="sub faq-disclaimer">Общая информация, а не медицинская консультация.</p>
      </div>
    </>
  )
}

export default function Faq({ onBack, initialTopic, initialQuestionId, embedded=false, onNavigate }: { onBack: () => void; initialTopic?: string; initialQuestionId?:number; embedded?:boolean; onNavigate?:()=>void }) {
  useBack(onBack)
  const [data, setData] = useState<FaqData | null>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    api<FaqData>('/api/faq').then(r => { if (active) setData(r ?? null) }).catch(() => { if (active) setData(null) })
    return () => { active = false }
  }, [attempt])
  return (
    <section className={'faq-page'+(embedded?' faq-embedded':'')}>
      {!embedded&&<button className="link faq-back" onClick={onBack}><Chevron dir="left" /> Назад</button>}
      <header className="card faq-hero">
        <div><small>Справочник NEX</small><h1>Частые <em>вопросы?</em></h1></div>
        <Mascot emotion="thinking" decorative />
      </header>
        {data ? <FaqContent data={data} initialTopic={initialTopic} initialQuestionId={initialQuestionId} onNavigate={onNavigate} /> : <>
          {data === undefined ? <p role="status">Загружаем вопросы…</p> : <>
            <Offline text="Не удалось загрузить вопросы. Проверь подключение к интернету." />
            <button className="btn btn-ghost" onClick={() => { setData(undefined); setAttempt(n => n + 1) }}>Повторить</button>
          </>}
        </>}
    </section>
  )
}

export function FaqEntry({ onOpen }: { onOpen: () => void }) {
  return (
      <button className="card profile-settings-entry profile-support-entry" onClick={onOpen}>
        <Icon name="book" size={23} />
        <span>
          <b>Частые вопросы</b>
          <small className="sub">Справочник NEX</small>
        </span>
        <Chevron dir="right" />
      </button>
  )
}
