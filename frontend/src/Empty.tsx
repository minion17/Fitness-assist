// Empty states: what will appear here and, optionally, the one action that fills it. No stock line drawings.
import { NexSpot } from './NexNote'
import type { MascotEmotion } from './mascotSkins'

export default function Empty({ title, text, action, nex = 'calm' }: {
  title?: string; text?: string; action?: { label: string; run: () => void }; nex?: MascotEmotion
}) {
  return (
    <div className={title ? 'empty has-nex' : 'empty'}>
      {title && <NexSpot emotion={nex} size={72} />}
      <div className="empty-copy">
        {title && <b>{title}</b>}
        {text && <span className="sub">{text}</span>}
        {action && <button className="btn empty-action" onClick={action.run}>{action.label}</button>}
      </div>
    </div>
  )
}
