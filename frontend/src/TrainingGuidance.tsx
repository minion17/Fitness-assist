import {Icon} from './icons'
import {Chevron} from './ui'

export const TRAINING_GUIDANCE_FAQ_ID=510
/** The answer lives in the same NEX FAQ as all other learning material. */
export default function TrainingGuidance({onOpen}:{onOpen:()=>void}) {
  return <button type="button" className="training-guidance-link" onClick={onOpen}><span className="training-guidance-icon"><Icon name="book" size={20}/></span><span><b>Как заниматься и прогрессировать?</b><small>Справочник NEX</small></span><Chevron dir="right"/></button>
}
