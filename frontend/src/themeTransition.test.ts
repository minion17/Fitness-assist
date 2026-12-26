import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { switchThemeWithMotion } from './themeTransition'
import { readFileSync } from 'node:fs'
beforeEach(()=>{vi.useFakeTimers();vi.stubGlobal('matchMedia',()=>({matches:false}));document.body.innerHTML='<button>theme</button>'})
afterEach(()=>{vi.runAllTimers();vi.useRealTimers();vi.unstubAllGlobals();document.body.innerHTML=''})
test('fallback switches immediately with a noninteractive temporary particle layer',()=>{
  const commit=vi.fn(); const btn=document.querySelector('button')!
  switchThemeWithMotion(btn,commit)
  expect(commit).toHaveBeenCalledTimes(1)
  const layer=document.querySelector('.theme-droplets')!
  expect(layer.getAttribute('aria-hidden')).toBe('true');expect(layer.children.length).toBeGreaterThan(10)
  for(const dot of Array.from(layer.children) as HTMLElement[]){
    expect(parseFloat(dot.style.getPropertyValue('--size'))).toBeLessThanOrEqual(6)
    expect(parseFloat(dot.style.getPropertyValue('--dx'))).toBeLessThan(0)
  }
  switchThemeWithMotion(btn,commit)
  expect(document.querySelectorAll('.theme-droplets')).toHaveLength(1)
  vi.advanceTimersByTime(1000)
  expect(document.querySelector('.theme-droplets')).toBeNull()
})
test('reduced motion applies the selection immediately without decorations',()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true}));const commit=vi.fn()
  switchThemeWithMotion(document.querySelector('button')!,commit)
  expect(commit).toHaveBeenCalledTimes(1);expect(document.querySelector('.theme-droplets')).toBeNull()
})

test('native snapshot transition ignores a superseded update and clears its mask after completion',async()=>{
  vi.stubGlobal('CSS',{supports:()=>true,registerProperty:()=>{}})
  const updates: Array<()=>void>=[], finishers: Array<()=>void>=[], skips: Array<ReturnType<typeof vi.fn>>=[]
  const original=Object.getOwnPropertyDescriptor(document,'startViewTransition')
  Object.defineProperty(document,'startViewTransition',{configurable:true,value:(update:()=>void)=>{
    updates.push(update); const skipTransition=vi.fn();skips.push(skipTransition)
    return {ready:Promise.resolve(),finished:new Promise<void>(resolve=>finishers.push(resolve)),skipTransition}
  }})
  try {
    const btn=document.querySelector('button')!,first=vi.fn(),last=vi.fn()
    switchThemeWithMotion(btn,first);switchThemeWithMotion(btn,last)
    expect(skips[0]).toHaveBeenCalledOnce(); updates[0]();updates[1]()
    expect(first).not.toHaveBeenCalled();expect(last).toHaveBeenCalledOnce()
    expect(document.documentElement.classList.contains('theme-dissolve-active')).toBe(true)
    finishers[0]();await Promise.resolve()
    expect(document.documentElement.classList.contains('theme-dissolve-active')).toBe(true)
    finishers[1]();await Promise.resolve()
    expect(document.documentElement.classList.contains('theme-dissolve-active')).toBe(false)
    expect(document.documentElement.style.getPropertyValue('--theme-mask-end')).toBe('')
  } finally {
    if(original)Object.defineProperty(document,'startViewTransition',original)
    else Reflect.deleteProperty(document,'startViewTransition')
  }
})

test('native wind uses a full-screen repeating grain field with constant timing, never a solid wipe',()=>{
  const transitionStyles=readFileSync('src/themeTransition.css','utf8')
  expect(transitionStyles).toMatch(/animation:\s*theme-wind-reveal\s+\d+ms\s+linear/)
  expect(transitionStyles).toMatch(/mask-repeat:\s*repeat,no-repeat/)
  expect(transitionStyles).toContain('--nextly-grain-mix:0')
  expect(transitionStyles).toContain('--nextly-grain-mix:1')
  expect(transitionStyles).not.toContain('linear-gradient(white,white)')
})
