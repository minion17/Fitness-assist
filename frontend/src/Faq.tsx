import { useEffect, useState } from 'react'
import { api } from './telegram'
import { Chevron, Sheet } from './ui'
import { Icon, type IconName } from './icons'
import { plural } from './plural'
import { Offline } from './NexNote'

type FaqData = { topics: { id: string; title: string }[]; items: { id: number; topic: string; q: string; a: string }[] }

const icons: Record<string, IconName> = {
  muscle: 'kettlebell', fat: 'flame', food: 'utensils', train: 'dumbbell',
  rest: 'moon', water: 'drop', start: 'leaf', habit: 'target', app: 'sparkles',
  cardio: 'heart', products: 'apple', body: 'profile',
}
const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').trim()
const topicTitle = (s: string) => s.replace(/^[^\p{L}\p{N}]+/u, '')
const countQuestions = (n: number) => `${n} ${plural(n, 'вопрос', 'вопроса', 'вопросов')}`

function FaqContent({ data }: { data: FaqData }) {
  const [topic, setTopic] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const q = norm(query)
  const selected = data.topics.find(t => t.id === topic)
  const browsing = !topic && !q
  const items = data.items.filter(i => (!selected || i.topic === topic) && (!q || norm(i.q + ' ' + i.a).includes(q)))
  const choose = (id: string) => { setTopic(id); setQuery(''); setOpen(null) }
  return (
    <>
      <div className="faq-search">
        <Icon name="search" size={19} />
        <input type="search" aria-label="Поиск по вопросам" placeholder={selected ? 'Поиск в теме' : 'Поиск по всем темам'} value={query}
          onChange={e => { setQuery(e.target.value); setOpen(null) }} />
        {query && <button aria-label="Очистить поиск" onClick={() => { setQuery(''); setOpen(null) }}><Icon name="close" size={18} /></button>}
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
            {items.map(i => (
              <li key={i.id}>
                <button className="faq-q" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}>
                  <span>{i.q}</span><Chevron />
                </button>
                <div className="faq-answer" aria-hidden={open !== i.id}>
                  <div><p className="faq-a">{i.a}</p></div>
                </div>
              </li>
            ))}
          </ul>
          {!items.length && <div className="faq-empty">
            <p>Ничего не нашлось. Попробуй другое слово.</p>
            {selected && <button className="link" onClick={() => setTopic('')}>Искать во всех темах</button>}
          </div>}
        </>}
        <p className="sub faq-disclaimer">Общая информация, а не медицинская консультация.</p>
      </div>
    </>
  )
}

export default function Faq() {
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<FaqData | null>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let active = true
    api<FaqData>('/api/faq').then(r => { if (active) setData(r ?? null) }).catch(() => { if (active) setData(null) })
    return () => { active = false }
  }, [attempt])
  return (
    <>
      <button className="card faq-poster" onClick={() => setOpen(true)}>
        <span>
          <small>Справочник NEX</small>
          <b>Частые вопросы?</b>
        </span>
        <Chevron dir="right" />
      </button>
      {open && <Sheet smooth title="Частые вопросы?" className="faq-sheet" onClose={() => setOpen(false)}>
        {data ? <FaqContent data={data} /> : <>
          {data === undefined ? <p role="status">Загружаем вопросы…</p> : <>
            <Offline text="Не удалось загрузить вопросы. Проверь подключение к интернету." />
            <button className="btn btn-ghost" onClick={() => { setData(undefined); setAttempt(n => n + 1) }}>Повторить</button>
          </>}
        </>}
      </Sheet>}
    </>
  )
}
