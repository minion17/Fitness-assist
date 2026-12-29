import './shop.css'
/** The class that paints a name (and the ring around a picture) in a style from the shop. */
export const nameStyle = (code?: string | null) => code ? `name-style style-${code}` : undefined
