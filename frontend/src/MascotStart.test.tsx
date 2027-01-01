import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Mascot } from './Mascot'
import { mascotImage, mascotLoop, MASCOT_SKINS } from './mascotSkins'

afterEach(()=>{cleanup();vi.restoreAllMocks()})
const skin=MASCOT_SKINS[0]
const image=()=>screen.getByAltText('Некс') as HTMLImageElement

test('a weak link still plays the original home loop after the small still and app are ready',()=>{
 const original=Object.getOwnPropertyDescriptor(navigator,'connection')
 Object.defineProperty(navigator,'connection',{configurable:true,value:{effectiveType:'3g',downlink:1,saveData:false}})
 try{
  const view=render(<Mascot skin={skin} emotion="calm" startupReady={false}/>)
  expect(image().getAttribute('src')).toBe(mascotImage(skin,'calm'))
  view.rerender(<Mascot skin={skin} emotion="calm" startupReady/>)
  // The small still has not loaded yet; the loop must not compete with it.
  expect(image().getAttribute('src')).toBe(mascotImage(skin,'calm'))
  fireEvent.load(image())
  expect(image().getAttribute('src')).toBe(mascotLoop(skin,'calm'))
 }finally{if(original)Object.defineProperty(navigator,'connection',original);else Reflect.deleteProperty(navigator,'connection')}
})

test('startup still remains during data loading and the loop starts once data and still are ready',()=>{
 const view=render(<Mascot skin={skin} emotion="calm" startupReady={false}/>)
 expect(image().getAttribute('src')).toBe(mascotImage(skin,'calm'))
 fireEvent.load(image())
 expect(image().getAttribute('src')).toBe(mascotImage(skin,'calm'))
 view.rerender(<Mascot skin={skin} emotion="calm" startupReady/>)
 expect(image().getAttribute('src')).toBe(mascotLoop(skin,'calm'))
 // A later mood has its own new small still before its larger loop.
 view.rerender(<Mascot skin={skin} emotion="happy" startupReady/>)
 expect(image().getAttribute('src')).toBe(mascotImage(skin,'happy'))
 fireEvent.load(image())
 expect(image().getAttribute('src')).toBe(mascotLoop(skin,'happy'))
})

test('reduced motion never mounts the sleeping animated layers',()=>{
 const old=Object.getOwnPropertyDescriptor(window,'matchMedia')
 Object.defineProperty(window,'matchMedia',{configurable:true,value:()=>({matches:true,addEventListener(){},removeEventListener(){}})})
 try{
  const {container}=render(<Mascot skin={skin} emotion="rest" startupReady/>)
  expect(container.querySelector('.nex-nap')).toBeNull()
  expect(image().getAttribute('src')).toBe(mascotImage(skin,'rest'))
 }finally{if(old)Object.defineProperty(window,'matchMedia',old);else Reflect.deleteProperty(window,'matchMedia')}
})
