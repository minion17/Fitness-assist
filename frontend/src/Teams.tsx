// Teams of friends: one weekly goal for all (workouts or kilograms lifted) and who added how much this week.
import { useCallback, useEffect, useState } from 'react'
import { api, postJson } from './telegram'
import { Bar } from './ui'
import './socialPoster.css'

type Member = { id: number; name: string; me: boolean; joined: boolean; workouts: number; tonnage: number }
type Team = { id: number; name: string; goal_kind: 'workouts' | 'tonnage'; goal: number; total: number; mine: boolean; invited: boolean; members: Member[] }
type Form = { name: string; goal_kind: Team['goal_kind']; goal: string; ids: number[] }

const kg = (n: number) => `${n.toLocaleString('ru-RU')} кг`
const amount = (t: Pick<Team, 'goal_kind'>, n: number) => t.goal_kind === 'workouts' ? `${n} трен.` : kg(n)

export default function Teams({ friends }: { friends: { id: number; name: string }[] }) {
  const [list, setList] = useState<Team[] | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [inviting, setInviting] = useState<{ team: number; ids: number[] } | null>(null)
  const [editing, setEditing] = useState<{ team: number; goal_kind: Team['goal_kind']; goal: string } | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => api<Team[]>('/api/teams').then((r) => setList(Array.isArray(r) ? r : [])).catch(() => setList([])), [])
  useEffect(() => { load() }, [load])

  async function act(run: () => Promise<unknown>) {
    setError('')
    try { await run(); await load(); return true } catch (e) { setError(e instanceof Error && e.message ? e.message : 'Не получилось'); return false }
  }
  const pick = (ids: number[], id: number) => ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]

  if (list === null) return null
  return (
    <section className="social-section challenges">
      <div className="card-head"><h2>Команды</h2>
        {friends.length > 0 && !form && <button className="link" onClick={() => setForm({ name: '', goal_kind: 'workouts', goal: '10', ids: [] })}>+ Новая</button>}</div>
      {!list.length && !form && <p className="sub">{friends.length ? 'Общая цель на неделю с друзьями: тренировки или килограммы, и видно, кто сколько добавил.' : 'Позови друга и соберите команду.'}</p>}
      {form && (
        <div className="challenge-form">
          <div className="input-wrap"><input aria-label="Название команды" placeholder="Название команды" maxLength={40} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="seg seg-row" role="group" aria-label="Цель на неделю">
            <button aria-pressed={form.goal_kind === 'workouts'} onClick={() => setForm({ ...form, goal_kind: 'workouts', goal: '10' })}>Тренировки</button>
            <button aria-pressed={form.goal_kind === 'tonnage'} onClick={() => setForm({ ...form, goal_kind: 'tonnage', goal: '10000' })}>Килограммы</button>
          </div>
          <div className="input-wrap"><input inputMode="numeric" aria-label="Цель на неделю на всех" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value.replace(/\D/g, '') })} />
            <i>{form.goal_kind === 'workouts' ? 'трен. в неделю' : 'кг в неделю'}</i></div>
          <span className="sub">Кого позвать</span>
          <div className="habit-chips">
            {friends.map((f) => <button key={f.id} className="habit-chip" aria-pressed={form.ids.includes(f.id)} onClick={() => setForm({ ...form, ids: pick(form.ids, f.id) })}>{f.name}</button>)}
          </div>
          <button className="btn" disabled={form.name.trim().length < 2 || !Number(form.goal)}
            onClick={() => act(() => api('/api/teams', postJson({ name: form.name, goal_kind: form.goal_kind, goal: Number(form.goal), friend_ids: form.ids }))).then((ok) => ok && setForm(null))}>
            Создать команду
          </button>
          <button className="link" onClick={() => setForm(null)}>Отмена</button>
        </div>
      )}
      {list.map((t) => {
        const joined = t.members.filter((m) => m.joined)
        const best = Math.max(1, ...joined.map((m) => t.goal_kind === 'workouts' ? m.workouts : m.tonnage))
        const outside = friends.filter((f) => !t.members.some((m) => m.id === f.id))
        return (
          <div className="challenge" key={t.id}>
            <div className="challenge-head">
              <div><b>{t.name}</b><span className="sub">Цель недели: {amount(t, t.goal)}</span></div>
              {t.mine && editing?.team !== t.id && <button className="link" onClick={() => setEditing({ team: t.id, goal_kind: t.goal_kind, goal: String(t.goal) })}>Изменить цель</button>}
            </div>
            {editing?.team === t.id && <div className="challenge-form">
              <div className="seg seg-row" role="group" aria-label="Новая цель">
                <button aria-pressed={editing.goal_kind === 'workouts'} onClick={() => setEditing({ ...editing, goal_kind: 'workouts', goal: '10' })}>Тренировки</button>
                <button aria-pressed={editing.goal_kind === 'tonnage'} onClick={() => setEditing({ ...editing, goal_kind: 'tonnage', goal: '10000' })}>Килограммы</button>
              </div>
              <div className="input-wrap"><input inputMode="numeric" aria-label="Новая цель на неделю" value={editing.goal} onChange={(e) => setEditing({ ...editing, goal: e.target.value.replace(/\D/g, '') })} />
                <i>{editing.goal_kind === 'workouts' ? 'трен. в неделю' : 'кг в неделю'}</i></div>
              <button className="btn" disabled={!Number(editing.goal)} onClick={() => act(() => api(`/api/teams/${t.id}/goal`, { ...postJson({ goal_kind: editing.goal_kind, goal: Number(editing.goal) }), method: 'PUT' })).then((ok) => ok && setEditing(null))}>Сохранить цель</button>
              <button className="link" onClick={() => setEditing(null)}>Отмена</button>
            </div>}
            {t.invited ? (
              <div className="row-actions">
                <button className="btn" onClick={() => act(() => api(`/api/teams/${t.id}/join`, { method: 'POST' }))}>Вступить</button>
                <button className="link" onClick={() => act(() => api(`/api/teams/${t.id}/leave`, { method: 'POST' }))}>Отказаться</button>
              </div>
            ) : <>
              <div className="team-total" role="status">
                <Bar value={t.total} goal={t.goal} />
                <span>{amount(t, t.total)} из {amount(t, t.goal)}{t.total >= t.goal ? ' — цель взята!' : ''}</span>
              </div>
              <table className="team-table">
                <thead><tr><th>Участник</th><th>Трен.</th><th>Объём</th></tr></thead>
                <tbody>{joined.map((m) => <tr key={m.id} className={m.me ? 'me' : undefined}>
                  <td>{m.name}{(t.goal_kind === 'workouts' ? m.workouts : m.tonnage) === best && best > 0 ? ' 🏆' : ''}</td><td>{m.workouts}</td><td>{kg(m.tonnage)}</td></tr>)}</tbody>
              </table>
              {t.members.some((m) => !m.joined) && <span className="sub">Ждём ответа: {t.members.filter((m) => !m.joined).map((m) => m.name).join(', ')}</span>}
              {inviting?.team === t.id ? <div className="challenge-form">
                <div className="habit-chips">{outside.map((f) => <button key={f.id} className="habit-chip" aria-pressed={inviting.ids.includes(f.id)}
                  onClick={() => setInviting({ ...inviting, ids: pick(inviting.ids, f.id) })}>{f.name}</button>)}</div>
                <button className="btn" disabled={!inviting.ids.length}
                  onClick={() => act(() => api(`/api/teams/${t.id}/invite`, postJson({ friend_ids: inviting.ids }))).then((ok) => ok && setInviting(null))}>Позвать</button>
                <button className="link" onClick={() => setInviting(null)}>Отмена</button>
              </div> : <div className="row-actions">
                {outside.length > 0 && <button className="link" onClick={() => setInviting({ team: t.id, ids: [] })}>Позвать друзей</button>}
                <button className="link" onClick={() => act(() => api(`/api/teams/${t.id}/leave`, { method: 'POST' }))}>Выйти</button>
              </div>}
            </>}
          </div>
        )
      })}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  )
}
