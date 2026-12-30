// "Друзья" (in Прогресс): invite link, weekly leaderboard, friendly duels and a share card sent by the bot.
import { Offline } from './NexNote'
import { Skeletons } from './ui'
import { useCallback, useEffect, useState } from 'react'
import { Mascot } from './Mascot'
import { Icon } from './icons'
import './socialPoster.css'
import Challenges from './Challenges'
import Teams from './Teams'
import { canStory, shareStory } from './story'
import { api, postJson, tg } from './telegram'
import { haptic } from './haptics'
import { nameStyle } from './nameStyle'

type Row = { style?: string | null; id: number; name: string; me: boolean; level: number; week_xp: number; streak: number; registered: boolean; trained_today?: boolean; cheered?: boolean }
type Duel = {
  id: number; metric: 'xp' | 'workouts'; days: number; status: 'pending' | 'active' | 'done'; incoming: boolean
  rival: string; rival_id: number; ends_at: string | null; result: 'win' | 'loss' | 'draw' | null; me?: number; them?: number
}
const METRIC = { xp: 'XP', workouts: 'тренировки' }
const daysLeft = (iso: string) => Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000))
const dayWord = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? 'день' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'дня' : 'дней')

export default function Friends() {
  const [board, setBoard] = useState<Row[] | null>(null)
  // 👏 for a friend's workout today: they get it in the bot, once a day per friend
  const cheer = (r: Row) => {
    haptic('success')
    setBoard((b) => b && b.map((x) => (x.id === r.id ? { ...x, cheered: true } : x)))
    api(`/api/friends/${r.id}/cheer`, postJson({ emoji: '👏' })).catch(() => setBoard((b) => b && b.map((x) => (x.id === r.id ? { ...x, cheered: false } : x))))
  }
  const [link, setLink] = useState<string | null>(null)
  const [groupLink, setGroupLink] = useState<string | null>(null) // t.me/<bot>?startgroup: the bot into a group chat
  const [duels, setDuels] = useState<Duel[]>([])
  const [challenge, setChallenge] = useState<{ friend: Row; metric: 'xp' | 'workouts'; days: 3 | 7 } | null>(null)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(() => Promise.all([
    api<{ invite_link: string | null; group_link?: string | null; board: Row[] }>('/api/friends').then((r) => { if (r) { setBoard(r.board); setLink(r.invite_link); setGroupLink(r.group_link ?? null) } }),
    api<Duel[]>('/api/duels').then((r) => r && setDuels(r)),
  ]).catch(() => setError('Нет связи. Друзей покажем, как только вернётся интернет')), [])
  useEffect(() => { load() }, [load])

  async function act(run: () => Promise<unknown>, done = '') {
    setError(''); setNote('')
    try { await run(); if (done) setNote(done); await load() } catch (e) { setError(e instanceof Error && e.message ? e.message : 'Не получилось. Попробуй ещё раз.') }
  }

  function invite() {
    if (!link) return
    const url = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Давай вместе в Nextly: дневник, тренировки и дуэли')}`
    if (tg?.openTelegramLink) tg.openTelegramLink(url)
    else window.open(url, '_blank')
  }

  if (!board) return error ? <Offline text={error} /> : <Skeletons rows={3} />
  const friends = board.filter((r) => !r.me)
  const open = duels.filter((d) => d.status !== 'done')
  const recent = duels.filter((d) => d.status === 'done').slice(0, 3)

  return (
    <>
      <section className="social-stack friends-area" aria-label="Друзья">
      <header className="social-hero friends-hero">
        <div className="social-hero-copy"><span className="social-kicker">NEXTLY / ВМЕСТЕ</span>
          <h2>Твои <em>друзья</em></h2><span className="social-time"><Icon name="profile" size={16}/> Друзей: {friends.length}</span>
        </div>
        <div className="social-hero-nex"><Mascot decorative emotion="happy"/></div>
      </header>
      <section className="social-panel">
        <div className="social-invite-copy"><Icon name="share" size={24}/><div><h3>Пригласи друга</h3><p>+50 XP, если он пользуется Nextly хотя бы 3 дня.</p></div></div>
        <div className="friends-actions">
          <button className="btn" disabled={!link} onClick={invite}>Пригласить друга</button>
          {canStory() && <button className="btn btn-ghost" onClick={() => act(() => shareStory({ kind: 'week' }))}>Неделя в историю</button>}
          <button className="btn btn-ghost" onClick={() => act(() => api('/api/share', { method: 'POST' }), 'Карточка недели придёт в чат с ботом. Перешли её кому хочешь.')}>{canStory() ? 'Карточкой в чат' : 'Поделиться неделей'}</button>
        </div>
        {!link && <p className="sub">Ссылка появится, когда бот будет запущен.</p>}
      </section>
      {groupLink && (
        <section className="social-panel friends-group">
          <h2>Рейтинг <em>в чате</em></h2>
          <p className="sub">Добавь Nextly в чат друзей, семьи или коллег: бот ведёт общий рейтинг недели, по понедельникам объявляет
            чемпиона, в четверг подначивает отстающих, а после тренировок пишет в чат.</p>
          <button className="btn btn-ghost" onClick={() => { if (tg?.openTelegramLink) tg.openTelegramLink(groupLink); else window.open(groupLink, '_blank') }}>Добавить в чат</button>
        </section>
      )}
      {note && <p className="sub friends-note" role="status">{note}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      {open.length > 0 && (
        <section className="social-section">
          <h2>Дуэли</h2>
          {open.map((d) => (
            <div key={d.id} className="duel">
              <div className="duel-main">
                <b>{d.rival}</b>
                <span className="sub">{METRIC[d.metric]}, {d.days} {dayWord(d.days)}{d.status === 'active' && d.ends_at ? `, осталось ${daysLeft(d.ends_at)} ${dayWord(daysLeft(d.ends_at))}` : ''}</span>
              </div>
              {d.status === 'active' && <span className={`duel-score${(d.me ?? 0) >= (d.them ?? 0) ? ' ahead' : ''}`}>{d.me} : {d.them}</span>}
              {d.status === 'pending' && (d.incoming ? (
                <div className="duel-answer">
                  <button className="btn" onClick={() => act(() => api(`/api/duels/${d.id}/accept`, { method: 'POST' }), 'Дуэль началась!')}>Принять</button>
                  <button className="link" onClick={() => act(() => api(`/api/duels/${d.id}/decline`, { method: 'POST' }))}>Отказаться</button>
                </div>
              ) : <span className="sub">ждём ответа</span>)}
            </div>
          ))}
        </section>
      )}

      {friends.length > 0 && (
        <section className="social-section">
          <div className="card-head"><h2>Рейтинг недели</h2><span className="sub">XP с понедельника</span></div>
          <ol className="board">
            {board.map((r, i) => (
              <li key={r.id} className={r.me ? 'me' : ''}>
                <span className="board-place">{i + 1}.</span>
                <div className="board-who">
                  <b className={nameStyle(r.style)}>{r.me ? 'Ты' : r.name}</b>
                  <span className="sub">Уровень {r.level}, серия {r.streak}{r.trained_today ? ', сегодня тренировка' : ''}</span>
                </div>
                {!r.me && r.trained_today && (r.cheered
                  ? <span className="cheer-sent" aria-label="Ты уже поддержал">👏</span>
                  : <button className="cheer-btn" aria-label={`Похвалить ${r.name} за тренировку`} onClick={() => cheer(r)}>👏</button>)}
                <span className="board-xp">{r.week_xp.toLocaleString('ru-RU')} XP</span>
                {!r.me && !r.registered && <span className="sub">без анкеты</span>}
                {!r.me && r.registered && !open.some((d) => d.rival_id === r.id) && (
                  <button className="link" aria-label={`Вызвать ${r.name} на дуэль`} onClick={() => setChallenge({ friend: r, metric: 'xp', days: 7 })}>Дуэль</button>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {challenge && (
        <section className="social-panel duel-form" aria-label="Новая дуэль">
          <h2>Дуэль с {challenge.friend.name}</h2>
          <details className="social-rules"><summary>Условия награды</summary><p>Без ставок: победитель получает +40 XP и бустер ×1,5 XP на 24 часа (до +50 XP). Награда — если вы друзья больше недели, оба по-настоящему пользуетесь Nextly (дневник или тренировки 5 дней из последних 14) и оба участвовали; с одним другом — раз в 2 недели, всего — до 2 наград в месяц.</p></details>
          <div className="seg seg-row" role="group" aria-label="Что считаем">
            {(['xp', 'workouts'] as const).map((m) => <button key={m} aria-pressed={challenge.metric === m} onClick={() => setChallenge({ ...challenge, metric: m })}>{m === 'xp' ? 'XP' : 'Тренировки'}</button>)}
          </div>
          <div className="seg seg-row" role="group" aria-label="Срок">
            {([3, 7] as const).map((n) => <button key={n} aria-pressed={challenge.days === n} onClick={() => setChallenge({ ...challenge, days: n })}>{n} {dayWord(n)}</button>)}
          </div>
          <div className="friends-actions">
            <button className="btn" onClick={() => act(async () => {
              await api('/api/duels', postJson({ friend_id: challenge.friend.id, metric: challenge.metric, days: challenge.days }))
              setChallenge(null)
            }, 'Вызов отправлен.')}>Вызвать</button>
            <button className="btn btn-ghost" onClick={() => setChallenge(null)}>Отмена</button>
          </div>
        </section>
      )}

      <Challenges friends={friends.map((f) => ({ id: f.id, name: f.name }))} />
      <Teams friends={friends.map((f) => ({ id: f.id, name: f.name }))} />
      {recent.length > 0 && (
        <section className="social-section">
          <h2>Прошедшие дуэли</h2>
          {recent.map((d) => (
            <div key={d.id} className="duel">
              <div className="duel-main"><b>{d.rival}</b><span className="sub">{METRIC[d.metric]} · {d.me} : {d.them}</span></div>
              <span className={`duel-result ${d.result}`}>{d.result === 'win' ? 'Победа' : d.result === 'loss' ? 'Поражение' : 'Ничья'}</span>
              {d.result === 'win' && canStory() && <button className="link" aria-label={`Победу над ${d.rival} — в историю`} onClick={() => act(() => shareStory({ kind: 'duel', duel_id: d.id }))}>В историю</button>}
            </div>
          ))}
        </section>
      )}
      </section>
    </>
  )
}
