import { useState, useRef } from 'react'
import DishPhoto, { dishPhoto } from './DishPhoto'
import PhotoViewer from './PhotoViewer'
import { Icon } from './icons'
import './RecipePhoto.css'

type Size = { w: number; h: number }

/** A square, uncropped recipe preview with the original asset in the native full-screen viewer. */
export default function RecipePhoto({ id, name }: { id: string; name: string }) {
  const src = dishPhoto(id)
  const trigger = useRef<HTMLButtonElement>(null)
  const [viewer, setViewer] = useState<{ photo: Size; card: Size } | null>(null)
  const open = () => {
    const image = trigger.current?.querySelector('img')
    const bounds = trigger.current?.getBoundingClientRect()
    setViewer({
      photo: { w: image?.naturalWidth || 700, h: image?.naturalHeight || 700 },
      card: { w: bounds?.width || 105, h: bounds?.height || 105 },
    })
  }
  const close = () => {
    setViewer(null)
    trigger.current?.focus({ preventScroll: true })
  }
  return <div className="recipe-photo-preview">
    {src ? <button className="recipe-photo-expand" ref={trigger} type="button" onClick={open} aria-haspopup="dialog" aria-label={`Увеличить фото: ${name}`}>
      <img src={src} alt={`Пример блюда: ${name}`} draggable={false} loading="lazy" />
      <span className="recipe-photo-zoom" aria-hidden="true"><Icon name="fullscreen" size={14}/></span>
    </button> : <DishPhoto className="recipe-photo-fallback" id={id} name={name} alt={`Пример блюда: ${name}`}/>}
    {src && viewer && <PhotoViewer {...viewer} at={{x:0,y:0}} label={`Фото: ${name}`} onClose={close}>
      <img className="recipe-photo-full" src={src} alt={`Пример блюда: ${name}`} draggable={false}/>
    </PhotoViewer>}
  </div>
}
