import { expect,test } from 'vitest'
import { publicMediaUrl, storyParams } from './story'

test('native story requires same-origin HTTPS and only Premium gets clickable widget',()=>{
  expect(publicMediaUrl('/api/story/week/opaque.mp4','https://nextly.test')).toBe('https://nextly.test/api/story/week/opaque.mp4')
  expect(()=>publicMediaUrl('/api/story/week/opaque.mp4','http://nextly.test')).toThrow()
  expect(()=>publicMediaUrl('https://other.test/media.mp4','https://nextly.test')).toThrow()
  const media={url:'/test.png',text:'x'.repeat(300),link:'https://t.me/nextly_test_bot?start=week'}
  expect(storyParams(media,false)).toEqual({text:'x'.repeat(200)})
  expect(storyParams(media,true)).toEqual({text:'x'.repeat(300),widget_link:{url:media.link,name:'Nextly'}})
  expect(storyParams({...media,link:'https://untrusted.test'},true)).toEqual({text:'x'.repeat(300)})
})
