// Nex in the places that used to be plain text: an empty list, a failed load. Wears the skin the person chose.
import { Icon } from './icons'
import type { ReactNode } from 'react'
import './NexNote.css'
import { mascotImage, readMascotSkin, type MascotEmotion } from './mascotSkins'

export function NexSpot({ emotion, size = 64 }: { emotion: MascotEmotion | 'water'; size?: number }) {
  return <img className="nex-spot" src={mascotImage(readMascotSkin(), emotion)} alt="" width={size} height={size} draggable={false} />
}

/** A load that failed because there is no connection: Nex is sad, the text says what comes back and when. */
export function Offline({ text }: { text: string }) {
  return (
    <div className="nex-note" role="alert">
      <NexSpot emotion="sad" />
      <p className="error">{text}</p>
    </div>
  )
}

/** A quiet shared poster for observations and contextual guidance, without changing the source text. */
export function NexInsight({ title, items, kind = 'СОВЕТ', onClose, closeLabel = 'Скрыть', regionLabel, nested = false, ordered = false, children }: {
  title: string; items: string[]; kind?: string; onClose?: () => void; closeLabel?: string; regionLabel?: string
  nested?: boolean; ordered?: boolean; children?: ReactNode
}) {
  if (!items.length) return null
  const Heading = nested ? 'h3' : 'h2'
  const List = ordered ? 'ol' : 'ul'
  return <section className={`nex-insight${nested ? ' nex-insight-nested' : ' card'}`} aria-label={regionLabel ?? title}>
    <div className="nex-insight-head">
      <div className="nex-insight-title"><span className="nex-insight-kicker"><Icon name="sparkles" size={15}/>NEX · {kind}</span><Heading>{title}</Heading></div>
      {onClose && <button type="button" className="nex-insight-close" aria-label={closeLabel} onClick={onClose}><Icon name="close" size={17}/></button>}
    </div>
    <List className={`nex-insight-list${ordered ? ' is-ordered' : ''}`}>
      {items.map((item, i) => <li key={i}>{item.split(/(\d+(?:[,.]\d+)?\s?%)/g).map((part, j) => j % 2 === 1 ? <strong key={j}>{part}</strong> : part)}</li>)}
    </List>
    {children}
  </section>
}
