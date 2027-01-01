import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { GuideScene, hasGuideScene } from './AcademyGuideVisuals'

afterEach(cleanup)

it.each([
 ['nutrition','energy','NEX собирает простую еду','nutrition-control.webp'],
 ['nutrition','label','NEX и кухонные весы','nutrition-label.webp'],
 ['training','function','NEX рядом с человеческим скафандром','training-capacity.webp'],
 ['training','progress','NEX сравнивает две гантели','training-progress.webp'],
 ['recovery','cycle','NEX закрывает ноутбук','recovery-energy.webp'],
 ['recovery','return','NEX держит стакан воды','recovery-return.webp'],
])('renders a distinct accessible original photographic poster for %s / %s',(course,section,label,assetName)=>{
 const {container}=render(<GuideScene course={course} section={section}/>)
 expect(hasGuideScene(course,section)).toBe(true)
 const poster=screen.getByRole('img',{name:new RegExp(label)})
 const filename=assetName??course+'-'+section+'.webp'
 expect(poster.getAttribute('src')).toBe('/images/academy/'+filename)
 expect(poster.getAttribute('width')).toBe('1024')
 expect(poster.getAttribute('height')).toBe('512')
 expect(poster.getAttribute('loading')).toBe('lazy')
 expect(container.querySelectorAll('img')).toHaveLength(1)
 expect(container.querySelector('figcaption')?.textContent?.length).toBeGreaterThan(20)
 expect(container.querySelector('svg')).toBeNull()
 const asset=readFileSync(new URL('../public/images/academy/'+filename,import.meta.url))
 expect(asset.subarray(0,4).toString()).toBe('RIFF')
 expect(asset.subarray(8,12).toString()).toBe('WEBP')
 expect(asset.length).toBeGreaterThan(30_000)
 expect(asset.length).toBeLessThan(150_000)
})

it('does not insert unrelated imagery for unillustrated sections',()=>{
 const {container}=render(<GuideScene course="nutrition" section="unknown"/>)
 expect(hasGuideScene('nutrition','unknown')).toBe(false)
 expect(container.firstChild).toBeNull()
})
