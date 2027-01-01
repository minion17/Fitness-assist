import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import MovementMediaStage from './MovementMediaStage'
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals()})
it('shows honest fallback for missing exact asset key',()=>{
 const {container}=render(<MovementMediaStage assetKey="UNKNOWN" name="Movement"/>)
 expect(screen.getByText('Демонстрация готовится')).toBeTruthy()
 expect(container.querySelector('[data-asset-key="UNKNOWN"]')?.getAttribute('data-media-status')).toBe('pending')
 expect(container.querySelector('video')).toBeNull()
})
it('animates only verified frames while running, freezes on pause and handles failure',()=>{
 vi.useFakeTimers()
 const media={kind:'frames' as const,frames:['/one.webp','/two.webp'] as const,holdMs:500}
 const {rerender}=render(<MovementMediaStage assetKey="exact" name="Movement" running media={media}/>)
 expect(screen.getByRole('img',{name:'Movement'}).getAttribute('src')).toBe('/one.webp')
 act(()=>vi.advanceTimersByTime(500))
 expect(screen.getByRole('img',{name:'Movement'}).getAttribute('src')).toBe('/two.webp')
 rerender(<MovementMediaStage assetKey="exact" name="Movement" media={media}/>)
 act(()=>vi.advanceTimersByTime(500))
 expect(screen.getByRole('img',{name:'Movement'}).getAttribute('src')).toBe('/two.webp')
 fireEvent.error(screen.getByRole('img',{name:'Movement'}))
 expect(screen.getByText('Демонстрация готовится')).toBeTruthy()
})
it('prefers first frame when reduced movement is requested',()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:()=>{},removeEventListener:()=>{}}))
 vi.useFakeTimers()
 render(<MovementMediaStage assetKey="exact" name="Movement" running media={{kind:'frames',frames:['/one.webp','/two.webp']}}/>)
 act(()=>vi.advanceTimersByTime(4000))
 expect(screen.getByRole('img',{name:'Movement'}).getAttribute('src')).toBe('/one.webp')
 expect(screen.queryByRole('button',{name:'Посмотреть демонстрацию'})).toBeNull()
})

it('loads a static poster instead of the motion asset when motion is reduced',()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:()=>{},removeEventListener:()=>{}}))
 const {container}=render(<MovementMediaStage assetKey="exact" name="Movement" running media={{kind:'video',src:'/example.mp4',poster:'/poster.webp'}}/>)
 expect(container.querySelector('video')).toBeNull()
 expect(screen.getByRole('img',{name:'Movement'}).getAttribute('src')).toBe('/poster.webp')
})
