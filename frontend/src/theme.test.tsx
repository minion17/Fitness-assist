import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ACCENTS, LIGHT, useTheme } from './theme'
vi.mock('./telegram',()=>({tg:undefined}))
beforeEach(()=>{localStorage.clear();document.documentElement.style.cssText='';delete document.documentElement.dataset.theme})
afterEach(()=>{cleanup();localStorage.clear();document.documentElement.style.cssText='';delete document.documentElement.dataset.theme})
const luminance=(hex:string)=>{const [r,g,b]=hex.match(/[\da-f]{2}/gi)!.map(x=>{const n=parseInt(x,16)/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b}
const contrast=(a:string,b:string)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
test('light theme uses readable accent ink and a brighter display accent for all original accents',()=>{
  const {result}=renderHook(()=>useTheme())
  act(()=>result.current.setPref('light'))
  for(const accent of ACCENTS){
    act(()=>result.current.setAccent(accent))
    const root=document.documentElement.style
    expect(root.getPropertyValue('--accent')).toBe(LIGHT[accent].text)
    expect(root.getPropertyValue('--accent')).toBe(LIGHT[accent].fill)
    expect(root.getPropertyValue('--accent-text')).toBe(LIGHT[accent].text)
    const display=root.getPropertyValue('--accent-display')
    expect(display).toBeTruthy()
    expect(display).not.toBe(root.getPropertyValue('--accent-text'))
    expect(luminance(display)).toBeGreaterThan(luminance(LIGHT[accent].text))
    expect(contrast(display,'#ffffff')).toBeGreaterThan(3)
    const channels=LIGHT[accent].text.slice(1).match(/../g)!.map(x=>parseInt(x,16))
    expect((Math.max(...channels)-Math.min(...channels))/Math.max(...channels)).toBeGreaterThan(.6)
    const tint=root.getPropertyValue('--accent-tint')
    expect(tint).toBeTruthy();expect(tint).not.toBe(accent)
    expect(luminance(tint)).toBeGreaterThan(.65)
    expect(contrast(root.getPropertyValue('--accent-text'),'#f2f3f5')).toBeGreaterThan(4.5)
    expect(contrast(root.getPropertyValue('--primary-bg'),'#ffffff')).toBeGreaterThan(4.5)
  }
  act(()=>result.current.setPref('dark'))
  expect(document.documentElement.style.getPropertyValue('--accent')).toBe(ACCENTS[3])
  expect(document.documentElement.style.getPropertyValue('--accent-tint')).toBe('')
  expect(document.documentElement.style.getPropertyValue('--accent-display')).toBe('')
  act(()=>result.current.setPref('green'))
  expect(document.documentElement.style.getPropertyValue('--accent-display')).toBe('')
})

test('rapid theme changes coalesce while the previous account save is pending',async()=>{
  let release:()=>void=()=>{}
  const capture=vi.fn().mockImplementationOnce(()=>new Promise<void>(resolve=>{release=resolve})).mockResolvedValue(undefined)
  const {result}=renderHook(()=>useTheme(capture))
  act(()=>{result.current.setPref('light')})
  act(()=>{result.current.setPref('green');result.current.setPref('dark');result.current.setAccent(ACCENTS[2])})
  expect(result.current.theme).toBe('dark');expect(capture).toHaveBeenCalledTimes(1)
  await act(async()=>{release();await Promise.resolve()})
  expect(capture).toHaveBeenCalledTimes(2);expect(capture).toHaveBeenLastCalledWith({theme:'dark',accent:ACCENTS[2]})
})

// Visible markers are a distinct palette role; strong ink is reserved for text and filled controls.
test('light orange is a warm, vivid accent rather than rust; display never replaces readable text',()=>{
  const {result}=renderHook(()=>useTheme())
  act(()=>{result.current.setPref('light');result.current.setAccent('#ff8a5b')})
  const root=document.documentElement.style
  expect(root.getPropertyValue('--accent-display')).toBe('#e06121')
  expect(root.getPropertyValue('--accent-text')).toBe('#b8491c')
  expect(contrast(root.getPropertyValue('--accent-display'),'#ffffff')).toBeGreaterThan(3)
  expect(contrast(root.getPropertyValue('--accent-text'),'#f2f3f5')).toBeGreaterThan(4.5)
})
