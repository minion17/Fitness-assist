// Nex in the places that used to be plain text: an empty list, a failed load. Wears the skin the person chose.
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
