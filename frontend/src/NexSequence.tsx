import { useEffect, useReducer, useRef } from 'react'
import { useBack } from './back'
import { Icon } from './icons'
import { readMascotSkin } from './mascotSkins'
import './nexSequence.css'

type Signal = 1 | 2 | 3 | 4
type Phase = 'ready' | 'memorize' | 'recall' | 'review' | 'complete'
type RoundResult = { length: number; points: number; missed?: number; skipped?: boolean }
type Game = {
  phase: Phase
  sequences: Signal[][]
  round: number
  entered: Signal[]
  results: RoundResult[]
}
type GameAction =
  | { type: 'start'; sequences: Signal[][] }
  | { type: 'recall' }
  | { type: 'answer'; signal: Signal }
  | { type: 'skip' }
  | { type: 'advance' }

const SIGNALS: readonly Signal[] = [1, 2, 3, 4]
const SIGNAL_NAMES: Record<Signal, string> = { 1: 'Круг', 2: 'Треугольник', 3: 'Квадрат', 4: 'Ромб' }
const ROUND_LENGTHS = [3, 4, 5, 6, 7] as const
const MAX_SCORE = ROUND_LENGTHS.reduce((sum, length) => sum + length, 0)
const initialGame: Game = { phase: 'ready', sequences: [], round: 0, entered: [], results: [] }

/** Local casual game: new sequence every round; no accounts, prizes or service calls. */
function newSeries(): Signal[][] {
  return ROUND_LENGTHS.map(length => {
    const sequence = Array.from({ length }, () => SIGNALS[Math.floor(Math.random() * SIGNALS.length)])
    // Avoid a trivial all-identical sequence without retry loops.
    if (sequence.every(signal => signal === sequence[0])) {
      sequence[length - 1] = SIGNALS[sequence[0] % SIGNALS.length]
    }
    return sequence
  })
}

function finishRound(game: Game, result: RoundResult, entered = game.entered): Game {
  return { ...game, phase: 'review', entered, results: [...game.results, result] }
}

function gameReducer(game: Game, action: GameAction): Game {
  switch (action.type) {
    case 'start':
      if (game.phase !== 'ready' && game.phase !== 'complete') return game
      return { ...initialGame, phase: 'memorize', sequences: action.sequences }
    case 'recall':
      return game.phase === 'memorize' ? { ...game, phase: 'recall' } : game
    case 'answer': {
      if (game.phase !== 'recall') return game
      const sequence = game.sequences[game.round]
      const position = game.entered.length
      if (position >= sequence.length) return game
      if (sequence[position] !== action.signal) {
        return finishRound(game, { length: sequence.length, points: position, missed: position })
      }
      const entered = [...game.entered, action.signal]
      return entered.length === sequence.length
        ? finishRound(game, { length: sequence.length, points: sequence.length }, entered)
        : { ...game, entered }
    }
    case 'skip':
      if (game.phase !== 'recall') return game
      return finishRound(game, { length: game.sequences[game.round].length, points: game.entered.length, skipped: true })
    case 'advance':
      if (game.phase !== 'review') return game
      return game.round === ROUND_LENGTHS.length - 1
        ? { ...game, phase: 'complete' }
        : { ...game, phase: 'memorize', round: game.round + 1, entered: [] }
  }
}

function Shape({ signal, size = 28 }: { signal: Signal; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke="currentColor"
    strokeWidth="2.35" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
    {signal === 1 ? <circle cx="16" cy="16" r="11"/>
      : signal === 2 ? <path d="M16 4 28 26H4Z"/>
      : signal === 3 ? <rect x="5" y="5" width="22" height="22" rx="3"/>
      : <path d="M16 3 29 16 16 29 3 16Z"/>}
  </svg>
}

function RoundRail({ game }: { game: Game }) {
  return <div className="nex-sequence-rail" role="group" aria-label="Прогресс серии">
    {ROUND_LENGTHS.map((length, i) => <span key={length}
      className={i < game.results.length ? 'is-completed' : i === game.round ? 'is-current' : ''}
      aria-label={`Раунд ${i+1}: ${i < game.results.length ? 'завершён' : i === game.round ? 'текущий' : 'впереди'}`}>
      {i < game.results.length ? <Icon name="tick" size={14}/> : <span aria-hidden="true">{i+1}</span>}
    </span>)}
  </div>
}

function DisplaySequence({ sequence, result }: { sequence: Signal[]; result?: RoundResult }) {
  return <ol className="nex-sequence-symbols" role="list"
    aria-label={result ? 'Правильная последовательность' : 'Последовательность для запоминания'}
    style={{ gridTemplateColumns: `repeat(${sequence.length},minmax(0,1fr))` }}>
    {sequence.map((signal, i) => {
      const status = !result ? '' : i < result.points ? 'is-correct' : i === result.missed ? 'is-missed' : 'is-unanswered'
      const label = `${i+1}. ${SIGNAL_NAMES[signal]}${result ? i < result.points ? ', верно' : i === result.missed ? ', ошибка' : ', пропуск' : ''}`
      return <li className={status} key={i} aria-label={label}>
        <Shape signal={signal}/>
        {result && <span aria-hidden="true">{i < result.points ? <Icon name="tick" size={14}/> : i === result.missed ? <Icon name="close" size={14}/> : '–'}</span>}
      </li>
    })}
  </ol>
}

function RecallTrack({ length, entered }: { length: number; entered: readonly Signal[] }) {
  return <div className="nex-sequence-symbols nex-sequence-track"
    role="list" aria-label="Твои сигналы" style={{ gridTemplateColumns: `repeat(${length},minmax(0,1fr))` }}>
    {Array.from({ length }, (_, i) => <span key={i} role="listitem"
      className={i < entered.length ? 'is-correct' : i === entered.length ? 'is-next' : ''}
      aria-label={i < entered.length ? `${i+1}. ${SIGNAL_NAMES[entered[i]]}, верно` : `${i+1}. Не заполнено`}>
      {i < entered.length ? <Shape signal={entered[i]}/> : <span className="nex-sequence-placeholder" aria-hidden="true"/>}
      {i < entered.length ? <Icon name="tick" size={13}/> : null}
    </span>)}
  </div>
}

export default function NexSequence({ onBack }: { onBack: () => void }) {
  const [game, dispatch] = useReducer(gameReducer, initialGame)
  const heading = useRef<HTMLHeadingElement>(null)
  const active = game.phase !== 'ready' && game.phase !== 'complete'
  const sequence = game.sequences[game.round] ?? []
  const roundResult = game.results[game.round]
  const points = game.results.reduce((sum, result) => sum + result.points, 0)
    + (game.phase === 'recall' ? game.entered.length : 0)
  useBack(onBack)
  useEffect(() => { window.scrollTo(0, 0) }, [])
  useEffect(() => {
    if (game.phase !== 'ready') heading.current?.focus()
  }, [game.phase, game.round])
  useEffect(() => {
    if (game.phase !== 'recall') return
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target
      if (event.defaultPrevented || event.repeat || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
          || (target instanceof HTMLElement && (target.isContentEditable || target.closest('input,textarea,select,[contenteditable="true"]')))) return
      if (!/^[1-4]$/.test(event.key)) return
      event.preventDefault()
      dispatch({ type: 'answer', signal: Number(event.key) as Signal })
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [game.phase])
  const start = () => dispatch({ type: 'start', sequences: newSeries() })

  return <section className="screen nex-sequence" aria-label="Мини-игра Последовательность">
    <header className="nex-sequence-heading">
      <button type="button" className="nex-sequence-back" onClick={onBack} aria-label="Назад">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>
        <span>Назад</span>
      </button>
      <span className="nex-sequence-kicker">МИНИ-ИГРЫ NEX</span>
    </header>
    <div className="nex-sequence-title">
      <h1><em>Последовательность</em></h1>
      <p>Мини-игра на запоминание порядка символов.</p>
    </div>

    {game.phase === 'ready' && <>
      <section className="nex-sequence-intro">
        <div className="nex-sequence-intro-copy">
          <span className="nex-sequence-eyebrow"><Icon name="target" size={16}/>ЛИЧНАЯ ИГРА</span>
          <h2>Запомни.<br/><em>Повтори.</em></h2>
          <p>Порядок меняется в каждом раунде. Запоминай в своём темпе.</p>
        </div>
        <div className="nex-sequence-art" aria-hidden="true"><img src={readMascotSkin().src} alt=""/></div>
        <div className="nex-sequence-intro-symbols" aria-hidden="true">{SIGNALS.map(signal => <span key={signal}><Shape signal={signal} size={25}/></span>)}</div>
      </section>
      <div className="nex-sequence-facts" aria-label="Правила игры">
        <div><strong>5</strong><small>раундов</small></div>
        <div><strong>3–7</strong><small>символов</small></div>
        <div><strong>25</strong><small>макс. очков</small></div>
      </div>
      <p className="nex-sequence-caption">Запомни ряд, скрой его и повтори кнопками или клавишами 1–4. Первый неверный сигнал завершает раунд. Времени на ответ столько, сколько нужно.</p>
      <button type="button" className="nex-sequence-primary" onClick={start}>Начать игру <Icon name="target" size={20}/></button>
    </>}

    {active && <>
      <section className="nex-sequence-status">
        <div className="nex-sequence-status-top">
          <span>Раунд <strong>{game.round+1}</strong> из 5</span>
          <div className="nex-sequence-score" role="group" aria-label="Очки серии"><strong>{points}</strong><span> / {MAX_SCORE}</span></div>
        </div>
        <RoundRail game={game}/>
      </section>

      {game.phase === 'memorize' && <section className="nex-sequence-board">
        <p className="nex-sequence-eyebrow">01 / ЗАПОМНИ</p>
        <h2 tabIndex={-1} ref={heading}>Запомни порядок</h2>
        <p className="nex-sequence-caption">Смотри на символы слева направо. Когда будешь готов, скрой ряд.</p>
        <DisplaySequence sequence={sequence}/>
        <button type="button" className="nex-sequence-primary" onClick={()=>dispatch({ type: 'recall' })}>Скрыть и повторить <Icon name="lock" size={19}/></button>
      </section>}

      {game.phase === 'recall' && <>
        <section className="nex-sequence-board nex-sequence-recall">
          <p className="nex-sequence-eyebrow">02 / ПОВТОРИ</p>
          <h2 ref={heading} tabIndex={-1}>Повтори последовательность</h2>
          <p className="nex-sequence-caption" role="status">{game.entered.length} / {sequence.length} сигналов</p>
          <RecallTrack length={sequence.length} entered={game.entered}/>
          <div className="nex-sequence-keys" role="group" aria-label="Кнопки символов">
            {SIGNALS.map(signal => <button type="button" className="nex-sequence-key" key={signal}
              onClick={()=>dispatch({ type: 'answer', signal })} aria-label={`${SIGNAL_NAMES[signal]}, клавиша ${signal}`}>
              <span className="nex-sequence-key-number" aria-hidden="true">{signal}</span>
              <Shape signal={signal} size={40}/>
              <span>{SIGNAL_NAMES[signal]}</span>
            </button>)}
          </div>
          <button type="button" className="nex-sequence-skip" onClick={()=>dispatch({ type: 'skip' })}>Пропустить раунд</button>
        </section>
      </>}

      {game.phase === 'review' && roundResult && <section className="nex-sequence-board nex-sequence-review">
        <p className="nex-sequence-eyebrow">03 / РЕЗУЛЬТАТ</p>
        <h2 ref={heading} tabIndex={-1}>Раунд завершён</h2>
        <div className="nex-sequence-round-score">{roundResult.points} / {roundResult.length}</div>
        <p className="nex-sequence-caption">{roundResult.missed !== undefined
          ? `Первый неверный сигнал: ${roundResult.missed+1}-й`
          : roundResult.skipped ? 'Раунд пропущен. Уже верные сигналы учтены.'
          : 'Все символы на своих местах.'}</p>
        <p className="nex-sequence-small-heading">Правильный ряд</p>
        <DisplaySequence sequence={sequence} result={roundResult}/>
        <button type="button" className="nex-sequence-primary" onClick={()=>dispatch({ type: 'advance' })}>
          {game.round === ROUND_LENGTHS.length-1 ? 'Итоги серии' : 'Следующий раунд'}
          <Icon name={game.round === ROUND_LENGTHS.length-1 ? 'trophy' : 'target'} size={19}/>
        </button>
      </section>}
    </>}

    {game.phase === 'complete' && <section className="nex-sequence-finish">
      <div className="nex-sequence-finish-top">
        <div className="nex-sequence-finish-copy">
          <p className="nex-sequence-eyebrow">ЛИЧНЫЙ РЕЗУЛЬТАТ</p>
          <h2 tabIndex={-1} ref={heading}>Серия завершена</h2>
          <strong className="nex-sequence-total">{points} / {MAX_SCORE}</strong>
          <p>верных сигналов за пять раундов</p>
        </div>
        <div className="nex-sequence-finish-art" aria-hidden="true"><Icon name="trophy" size={70}/></div>
      </div>
      <ul className="nex-sequence-result-list" aria-label="Результаты раундов">
        {game.results.map((result,i)=><li key={i}><span>Раунд {i+1}</span><div className="nex-sequence-result-track" aria-hidden="true"><i style={{width:`${result.points/result.length*100}%`}}/></div><b aria-label={`${result.points} из ${result.length}`}>{result.points}/{result.length}</b></li>)}
      </ul>
      <button type="button" className="nex-sequence-primary" onClick={start}>Сыграть снова <Icon name="repeat" size={19}/></button>
      <button type="button" className="nex-sequence-skip" onClick={onBack}>Закончить игру</button>
    </section>}

    <footer className="nex-sequence-footer">
      <span><Icon name="lock" size={15}/>0 XP · 0 алмазов</span>
      <p>Игра не изменяет тренировочный план, баланс и достижения. Результат остаётся в текущей сессии, без публикации или ставок.</p>
    </footer>
  </section>
}
