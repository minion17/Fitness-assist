// Home: «Частые вопросы» — ready answers (how to gain mass, how much protein…), the same ones the bot gives. Opens a sheet with search and topics.
import { useEffect, useState } from 'react'
import { api } from './telegram'
import { Chevron, Sheet } from './ui'
import { Icon } from './icons'
import { Offline } from './NexNote'

type FaqData = { topics: { id: string; title: string }[]; items: { id: number; topic: string; q: string; a: string }[] }

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е')

function FaqSheet({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<FaqData | null>(null)
  const [failed, setFailed] = useState(false)
  const [topic, setTopic] = useState('')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => { api<FaqData>('/api/faq').then((d) => (d ? setData(d) : setFailed(true))).catch(() => setFailed(true)) }, [])
  const q = norm(query.trim())
  const items = (data?.items ?? []).filter((i) => (!topic || i.topic === topic) && (!q || norm(i.q + ' ' + i.a).includes(q)))
  return (
    <Sheet title="Частые вопросы" onClose={onClose}>
      {failed && <Offline text="Не загрузились. Проверь интернет и открой снова" />}
      {data && (
        <>
          <input type="search" aria-label="Поиск по вопросам" placeholder="Например: белок, сон, креатин" value={query}
            onChange={(e) => { setQuery(e.target.value); setOpen(null) }} />
          <div className="habit-chips" role="group" aria-label="Тема">
            <button type="button" className="habit-chip" aria-pressed={!topic} onClick={() => setTopic('')}>Все</button>
            {data.topics.map((t) => <button key={t.id} type="button" className="habit-chip" aria-pressed={topic === t.id} onClick={() => setTopic(t.id)}>{t.title}</button>)}
          </div>
          <ul className="faq-list">
            {items.map((i) => (
              <li key={i.id}>
                <button className="faq-q" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}>
                  <span>{i.q}</span><span className={open === i.id ? 'step-go open' : 'step-go'} aria-hidden="true"><Chevron dir="right" /></span>
                </button>
                {open === i.id && <p className="faq-a">{i.a}</p>}
              </li>
            ))}
          </ul>
          {!items.length && <p className="sub">Ничего не нашлось. Спроси Нэкса в чате с ботом.</p>}
          <p className="sub">Общая информация, а не медицинская консультация.</p>
        </>
      )}
    </Sheet>
  )
}

export default function Faq() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <section className="card home-rows">
        <button className="home-row" onClick={() => setOpen(true)}>
          <span className="home-row-icon" aria-hidden="true"><Icon name="book" /></span>
          <span className="step-text"><b>Частые вопросы</b><br /><small>Как набрать массу, сколько белка, что делать при плато</small></span>
          <span className="step-go" aria-hidden="true"><Chevron dir="right" /></span>
        </button>
      </section>
      {open && <FaqSheet onClose={() => setOpen(false)} />}
    </>
  )
}
