// Before anything else: consent to data processing (152-ФЗ), and a separate optional one for health data.
// Also the Profile card to change the health consent or delete the account.
import { useRef, useState } from 'react'
import {accountOwner,removePrivate,retireAccountStorage} from './accountCache'
import { saveSnapshot } from './snapshot'
import { api, ApiError, postJson, tg } from './telegram'
import { Chevron, Sheet } from './ui'
import { Icon } from './icons'

export type ConsentState = { ok: boolean; health: boolean; ai?: boolean; docs?: boolean; version?: string | null; url: string | null }

function Policy({ url }: { url: string | null }) {
  return url ? <a href={url} target="_blank" rel="noreferrer">политикой конфиденциальности</a> : <>политикой конфиденциальности</>
}

const Doc = ({ name, children }: { name: string; children: string }) => <a href={`/legal/${name}`} target="_blank" rel="noreferrer">{children}</a>

/** docs: the documents are published at /legal; hadHealth: an earlier health consent, whose answers go if it isn't given again. */
export default function Consent({ url, docs, version, hadHealth, onDone }: { url: string | null; docs?: boolean; version?: string | null; hadHealth?: boolean; onDone: (health: boolean, ai: boolean) => void | Promise<void> }) {
  const [terms, setTerms] = useState(false)
  const [ai, setAi] = useState(false)
  const [main, setMain] = useState(false)
  const [health, setHealth] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function go() {
    if (!main || (docs && (!terms || !version))) return
    setBusy(true); setError('')
    try {
      const response = await api<{ consent?: boolean }>('/api/consent', postJson(docs ? { health, ai, terms, main, documents_version: version } : { health }))
      if (docs && response?.consent !== true) throw new Error('Нет подтверждения согласия')
      await onDone(health, ai)
    } catch (error) {
      setError(error instanceof ApiError && error.status === 409 ? 'Документы обновились. Перезапусти приложение и подтверди актуальные документы.' : 'Не получилось сохранить. Проверь связь и попробуй ещё раз.')
    } finally { setBusy(false) }
  }

  return (
    <main className="screen consent">
      <h1 className="home-title">Перед началом</h1>
      <p className="sub">Nextly хранит анкету, дневник питания, воду, тренировки и замеры, чтобы считать твою норму и напоминать о важном. Данные не продаём и не передаём рекламным сетям.</p>
      <section className="consent-options">
        {docs && <label className="consent-check">
          <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          <span className="consent-mark" aria-hidden="true"><Icon name="tick" size={26} /></span>
          <span><b>Принимаю соглашение</b><span className="sub"><Doc name="terms">Пользовательское соглашение</Doc>: ориентиры вместо медицинских назначений, возраст от 14 лет.</span></span>
        </label>}
        <label className="consent-check">
          <input type="checkbox" checked={main} onChange={(e) => setMain(e.target.checked)} />
          <span className="consent-mark" aria-hidden="true"><Icon name="tick" size={26} /></span>
          <span><b>Согласен на обработку персональных данных</b><span className="sub">{docs ? <><Doc name="consent">Текст согласия</Doc>. Анкета, дневник, вода, тренировки, замеры, в соответствии с <Policy url={url} />.</> : <>Анкета, дневник, вода, тренировки, замеры — в соответствии с <Policy url={url} />. Фото еды уходят на распознавание и не сохраняются.</>}</span></span>
        </label>
        <label className="consent-check">
          <input type="checkbox" checked={health} onChange={(e) => setHealth(e.target.checked)} />
          <span className="consent-mark" aria-hidden="true"><Icon name="tick" size={26} /></span>
          <span><b>Учитывать здоровье — по желанию</b><span className="sub">Аллергии, травмы и, если захочешь, анкета для тренера, чтобы не советовать лишнего. Без этой галочки таких вопросов в анкете не будет. Можно поменять в профиле.{docs && <> <Doc name="health">Текст согласия</Doc></>}</span>
          {hadHealth && !health && <span className="sub"><b>Раньше ты это включал. Без галочки удалятся сохранённые сведения об аллергиях и травмах, записи дневника здоровья (анализы, БАДы и отметки приёма), анкета для тренера, сохранённый персональный рацион и аллергии из предпочтений питания.</b></span>}</span>
        </label>
        {docs && <label className="consent-check">
          <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} />
          <span className="consent-mark" aria-hidden="true"><Icon name="tick" size={26} /></span>
          <span><b>Разрешить ИИ — по желанию</b><span className="sub">Фото еды и вопросы Нексу обрабатывает сервис в США. Имя и данные о здоровье не передаются. Можно поменять в профиле. <Doc name="ai">Текст согласия</Doc></span></span>
        </label>}
      </section>
      {docs && !version && <p className="error" role="alert">Обнови приложение, чтобы загрузить актуальные документы.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn consent-continue" disabled={!main || (docs && (!terms || !version)) || busy} onClick={go}>{busy ? 'Сохраняем…' : 'Продолжить'}</button>
      <p className="sub">Удалить аккаунт и все данные можно в любой момент: Профиль → Настройки → Данные и конфиденциальность → «Удалить аккаунт и все данные» или команда /delete в боте.</p>
    </main>
  )
}

/** Profile: health consent switch and account deletion. */
export function PrivacyCard({ consent, onHealth, onAi, onDeleted }: { consent: ConsentState; onHealth: (health: boolean) => void; onAi?: (ai: boolean) => void; onDeleted?:()=>void }) {
  const [ask, setAsk] = useState(false)
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle')

  const [exported, setExported] = useState<'idle' | 'busy' | 'sent'>('idle')
  const [exportError, setExportError] = useState('')
  const [healthAsk,setHealthAsk]=useState(false)
  const [healthBusy,setHealthBusy]=useState(false)
  const [healthError,setHealthError]=useState('')
  const healthLock=useRef(false)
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

  async function updateHealth(next:boolean) {
    if(healthLock.current)return
    const owner=accountOwner()
    healthLock.current=true;setHealthBusy(true);setHealthError('')
    try {
      const result=await api<{health_consent:boolean}>('/api/consent', postJson({health:next}))
      if(accountOwner()!==owner)return
      if(result?.health_consent!==next)throw new Error('Consent not confirmed')
      if(!next){removePrivate('setly-q-short-v2',owner);saveSnapshot(null,owner)}
      onHealth(next);setHealthAsk(false)
    } catch {
      if(accountOwner()===owner)setHealthError('Не удалось сохранить изменение согласия. Попробуй ещё раз.')
    } finally {
      healthLock.current=false
      if(accountOwner()===owner)setHealthBusy(false)
    }
  }
  function toggleHealth() {
    if(healthBusy)return
    setHealthError('')
    // Giving consent remains a single action. Withdrawal deletes existing records,
    // so explain the exact effect and offer cancellation before sending any request.
    if(consent.health)setHealthAsk(true)
    else void updateHealth(true)
  }
  function cancelHealth(){if(!healthBusy){setHealthAsk(false);setHealthError('')}}

  async function toggleAi() {
    const next = !consent.ai, owner = accountOwner()
    try { await api('/api/consent', postJson({ health: consent.health, ai: next })); if (accountOwner() === owner) onAi?.(next) } catch { /* the switch stays as it was */ }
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
        <input type="checkbox" checked={consent.health} disabled={healthBusy} onChange={toggleHealth} />
        <span><b>Учитывать данные о здоровье</b><span className="sub">{consent.health ? 'Отзыв согласия удаляет связанные записи. Перед удалением покажем список.' : 'Включи, чтобы учитывать аллергии и травмы в анкете.'}</span></span>
      </label>
      {healthError&&!healthAsk&&<p className="error" role="alert">{healthError}</p>}
      {consent.docs && <label className="consent-check">
        <input type="checkbox" checked={Boolean(consent.ai)} onChange={toggleAi} />
        <span><b>Разрешить ИИ</b><span className="sub">Фото еды и вопросы Нексу обрабатывает сервис в США, без имени и данных о здоровье. <Doc name="ai">Подробнее</Doc></span></span>
      </label>}
      <div className="row">
        <div className="row-main"><div className="row-title">Мои данные</div><div className="row-sub">{exported === 'sent' ? 'Файл придёт в чат с ботом через минуту' : 'Анкета, дневник, тренировки, согласия — таблицами для Excel'}</div></div>
        <button className="link" disabled={exported !== 'idle'} onClick={exportData}>{exported === 'busy' ? '…' : exported === 'sent' ? '✓' : 'Скачать'}</button>
      </div>
      {exportError && <p className="error" role="alert">{exportError}</p>}
      {consent.url && <a className="link" href={consent.url} target="_blank" rel="noreferrer">Политика конфиденциальности</a>}
      {consent.docs && <><Doc name="terms">Пользовательское соглашение</Doc><Doc name="consent">Согласие на обработку данных</Doc><Doc name="health">Согласие на данные о здоровье</Doc></>}
      <button className="link danger" onClick={() => setAsk(true)}>Удалить аккаунт и все данные</button>
      </div>
      {healthAsk && <Sheet title="Отозвать согласие?" onClose={cancelHealth}>
        <p className="sub">При отзыве согласия будут удалены:</p>
        <ul className="privacy-withdraw-list">
          <li>Сохранённые сведения об аллергиях и травмах, включая аллергии в предпочтениях питания.</li>
          <li>Записи дневника здоровья: анализы и БАДы, отметки о приёме.</li>
          <li>Заполненная анкета для тренера.</li>
          <li>Сохранённый персональный рацион.</li>
        </ul>
        <p className="sub">Обычный дневник питания, вода и тренировки не удаляются. Вернуть удалённые записи включением согласия нельзя.</p>
        {healthError&&<p className="error" role="alert">{healthError}</p>}
        <button className="btn btn-danger" disabled={healthBusy} onClick={()=>void updateHealth(false)}>{healthBusy?'Отзываем согласие…':'Отозвать и удалить данные'}</button>
        <button className="btn btn-ghost" disabled={healthBusy} onClick={cancelHealth}>Отмена</button>
      </Sheet>}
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
