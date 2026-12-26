import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ACCENTS, LIGHT, useTheme } from './theme'
vi.mock('./telegram',()=>({tg:undefined}))
beforeEach(()=>{localStorage.clear();document.documentElement.style.cssText='';delete document.documentElement.dataset.theme})
afterEach(()=>{cleanup();localStorage.clear();document.documentElement.style.cssText='';delete document.documentElement.dataset.theme})
const luminance=(hex:string)=>{const [r,g,b]=hex.match(/[\da-f]{2}/gi)!.map(x=>{const n=parseInt(x,16)/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b}
const contrast=(a:string,b:string)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
test('light theme uses a distinct coordinated muted fill, text and pastel ambient tint for all original accents',()=>{
  const {result}=renderHook(()=>useTheme())
  act(()=>result.current.setPref('light'))
  for(const accent of ACCENTS){
    act(()=>result.current.setAccent(accent))
    const root=document.documentElement.style
    expect(root.getPropertyValue('--accent')).toBe(LIGHT[accent].fill)
    const tint=root.getPropertyValue('--accent-tint')
    expect(tint).toBeTruthy();expect(tint).not.toBe(accent)
    expect(luminance(tint)).toBeGreaterThan(.65)
    expect(contrast(root.getPropertyValue('--accent-text'),'#e9edf3')).toBeGreaterThan(4.5)
    expect(contrast(root.getPropertyValue('--primary-bg'),'#ffffff')).toBeGreaterThan(4.5)
  }
  act(()=>result.current.setPref('dark'))
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe(ACCENTS[3])
  expect(document.documentElement.style.getPropertyValue('--accent-tint')).toBe('')
})
