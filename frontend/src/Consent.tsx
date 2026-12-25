// Before anything else: consent to data processing (152-ФЗ), and a separate optional one for health data.
// Also the Profile card to change the health consent or delete the account.
import { useState } from 'react'
import {accountOwner,removePrivate,retireAccountStorage} from './accountCache'
import { saveSnapshot } from './snapshot'
import { api, ApiError, postJson, tg } from './telegram'
import { Chevron, Sheet } from './ui'
import { Icon } from './icons'

export type ConsentState = { ok: boolean; health: boolean; url: string | null }

function Policy({ url }: { url: string | null }) {
  return url ? <a href={url} target="_blank" rel="noreferrer">политикой конфиденциальности</a> : <>политикой конфиденциальности</>
}

export default function Consent({ url, onDone }: { url: string | null; onDone: (health: boolean) => void }) {
  const [main, setMain] = useState(false)
  const [health, setHealth] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function go() {
    setBusy(true); setError('')
    try {
      await api('/api/consent', postJson({ health }))
      onDone(health)
    } catch {
      setError('Не получилось сохранить. Проверь связь и попробуй ещё раз.')
    } finally { setBusy(false) }
  }

  return (
    <main className="screen consent">
      <h1 className="home-title">Перед началом</h1>
      <p className="sub">Nextly хранит анкету, дневник питания, воду, тренировки и замеры, чтобы считать твою норму и напоминать о важном. Данные не продаём и не передаём рекламным сетям.</p>
      <section className="consent-options">
        <label className="consent-check">
          <input type="checkbox" checked={main} onChange={(e) => setMain(e.target.checked)} />
          <span className="consent-mark" aria-hidden="true"><Icon name="tick" size={26} /></span>
          <span><b>Согласен на обработку персональных данных</b><span className="sub">Анкета, дневник, вода, тренировки, замеры — в соответствии с <Policy url={url} />. Фото еды уходят на распознавание и не сохраняются.</span></span>
        </label>
        <label className="consent-check">
          <input type="checkbox" checked={health} onChange={(e) => setHealth(e.target.checked)} />
          <span className="consent-mark" aria-hidden="true"><Icon name="tick" size={26} /></span>
          <span><b>Учитывать здоровье — по желанию</b><span className="sub">Аллергии и травмы, чтобы не советовать лишнего. Без этой галочки таких вопросов в анкете не будет. Можно поменять в профиле.</span></span>
        </label>
      </section>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn consent-continue" disabled={!main || busy} onClick={go}>{busy ? 'Сохраняем…' : 'Продолжить'}</button>
      <p className="sub">Удалить аккаунт и все данные можно в любой момент: Профиль → «Удалить аккаунт» или команда /delete в боте.</p>
    </main>
  )
}

/** Profile: health consent switch and account deletion. */
export function PrivacyCard({ consent, onHealth, onDeleted }: { consent: ConsentState; onHealth: (health: boolean) => void; onDeleted?:()=>void }) {
  const [ask, setAsk] = useState(false)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')

  const [exported, setExported] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [exportError, setExportError] = useState('')
  async function exportData() { // the bot sends a zip of CSV files: the data is yours, take it anywhere
    setExportError('')
    setExported('busy')
    try {
      const result = await api('/api/export', postJson({}))
      if (result === null) throw new Error('Нет авторизации')
      setExported('sent')
    } catch (error) {
      if (error instanceof ApiError && error.status === 429) {
        setExported('sent')
      } else {
        setExported('idle')
        setExportError('Не удалось запросить файл. Проверь подключение и попробуй ещё раз.')
      }
    }
  }

  async function toggleHealth() {
    const next = !consent.health,owner=accountOwner()
    try { await api('/api/consent', postJson({ health: next })); if(accountOwner()!==owner)return;if(!next){removePrivate('setly-q-short-v2',owner);saveSnapshot(null,owner)};onHealth(next) } catch { /* the switch stays as it was */ }
  }

  async function remove() {
    setState('busy')
    try {
      const owner=accountOwner();if(owner===null)throw new Error('Нет авторизации')
      await api('/api/account', { method: 'DELETE' })
      retireAccountStorage(owner)
      setState('done');onDeleted?.()
      setTimeout(() => tg?.close?.(), 2500)
    } catch { setState('error') }
  }

  return (
    <details className="card privacy-card">
      <summary>Данные и конфиденциальность <Chevron /></summary>
      <div className="privacy-content">
      <label className="consent-check">
        <input type="checkbox" checked={consent.health} onChange={toggleHealth} />
        <span><b>Учитывать аллергии и травмы</b><span className="sub">{consent.health ? 'Если выключить, сотрутся эти ответы и список БАДов из чата с ботом.' : 'Включи, чтобы указать их в анкете.'}</span></span>
      </label>
      <div className="row">
        <div className="row-main"><div className="row-title">Мои данные</div><div className="row-sub">{exported === 'sent' ? 'Файл придёт в чат с ботом через минуту' : 'Питание, вес, вода и тренировки — таблицами для Excel'}</div></div>
        <button className="link" disabled={exported !== 'idle'} onClick={exportData}>{exported === 'busy' ? '…' : exported === 'sent' ? '✓' : 'Скачать'}</button>
      </div>
      {exportError && <p className="error" role="alert">{exportError}</p>}
      {consent.url && <a className="link" href={consent.url} target="_blank" rel="noreferrer">Политика конфиденциальности</a>}
      <button className="link danger" onClick={() => setAsk(true)}>Удалить аккаунт и все данные</button>
      </div>
      {ask && (
        <Sheet title="Удалить аккаунт?" onClose={() => state !== 'busy' && setAsk(false)}>
          {state === 'done' ? <p>Готово: аккаунт и данные удалены. Вернёшься, начнём с чистого листа.</p> : <>
            <p className="sub">Удалятся анкета, дневник, тренировки, замеры, привычки, друзья и XP. Это нельзя отменить. Из резервных копий данные исчезнут в течение 14 дней.</p>
            {state === 'error' && <p className="error" role="alert">Не получилось удалить. Попробуй ещё раз.</p>}
            <button className="btn btn-danger" disabled={state === 'busy'} onClick={remove}>{state === 'busy' ? 'Удаляем…' : 'Удалить навсегда'}</button>
            <button className="btn btn-ghost" onClick={() => setAsk(false)}>Отмена</button>
          </>}
        </Sheet>
      )}
    </details>
  )
}
