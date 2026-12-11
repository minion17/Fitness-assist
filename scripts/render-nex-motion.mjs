/** Local, deterministic NEX renders. Node 24+, HyperFrames 0.10.29 and FFmpeg.
 * node scripts/render-nex-motion.mjs --prepare
 * Render the prepared tools/nex-motion project with HyperFrames (see README).
 * Source PNGs are never changed; their original eye pixels are animated separately.
 */
import { mkdirSync, copyFileSync, writeFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { NEX_ARMS } from '../frontend/src/mascotRig.ts'

const repo = fileURLToPath(new URL('../', import.meta.url))
const project = resolve(repo, 'tools/nex-motion')
const emotions = ['happy', 'celebrate', 'encouraging', 'calm', 'sad', 'rest', 'workout-done']

function character(emotion, duration) {
  const eyes = ['sad', 'rest', 'celebrate'].includes(emotion) ? emotion : 'white'
  return `<div id="character" class="clip" data-start="0" data-duration="${duration}" data-track-index="2">
    <div id="rig">
      <img id="body" src="assets/nex-white-body-base.png" alt="NEX" />
      <svg id="face" viewBox="0 0 1254 1254" aria-hidden="true">
        <defs>
          <filter id="eye-ink" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 2.4 -.75 0" /></filter>
          <clipPath id="plate"><ellipse cx="625" cy="620" rx="250" ry="115" /></clipPath>
          <clipPath id="left-eye"><ellipse cx="500" cy="620" rx="94" ry="91" /></clipPath>
          <clipPath id="right-eye"><ellipse cx="740" cy="620" rx="94" ry="91" /></clipPath>
          <clipPath id="left-arm"><path d="${NEX_ARMS.original.left.path}" /></clipPath>
          <clipPath id="right-arm"><path d="${NEX_ARMS.original.right.path}" /></clipPath>
        </defs>
        <image href="assets/nex-face-base.png" width="1254" height="1254" clip-path="url(#plate)" />
        <g id="arm-left"><g clip-path="url(#left-arm)"><image href="assets/nex-white.png" width="1254" height="1254" /></g></g>
        <g id="arm-right"><g clip-path="url(#right-arm)"><image href="assets/nex-white.png" width="1254" height="1254" /></g></g>
        <g id="eye-left"><g clip-path="url(#left-eye)" filter="url(#eye-ink)"><image href="assets/nex-${eyes}.png" width="1254" height="1254" /></g></g>
        <g id="eye-right"><g clip-path="url(#right-eye)" filter="url(#eye-ink)"><image href="assets/nex-${eyes}.png" width="1254" height="1254" /></g></g>
      </svg>
    </div>
  </div>`
}

const sharedCSS = `*{box-sizing:border-box;margin:0;padding:0} html,body{width:100%;height:100%;overflow:hidden;background:transparent}
  #root{position:relative;width:100%;height:100%;isolation:isolate} .clip,#rig{position:absolute;inset:0}
  #body,#face{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
  #rig{transform-origin:50% 76%} #eye-left,#eye-right{transform-box:view-box}
  #eye-left{transform-origin:500px 620px} #eye-right{transform-origin:740px 620px}
  #arm-left,#arm-right{transform-box:view-box}
  #arm-left{transform-origin:350px 800px} #arm-right{transform-origin:893px 797px}`

const wink = (at, both = false) => `tl.to('${both ? '#eye-left,#eye-right' : '#eye-right'}',{scaleY:.065,duration:.10,ease:'power2.in'},${at})
  .to('${both ? '#eye-left,#eye-right' : '#eye-right'}',{scaleY:1,duration:.16,ease:'power2.out'},${at + .18});`

function html({ size, duration, emotion, avatar = false }) {
  const id = avatar ? 'nex-avatar' : `nex-${emotion}`
  const ring = avatar ? `<div id="ground" class="clip" data-start="0" data-duration="${duration}" data-track-index="0"></div>
    <div id="ring-layer" class="clip" data-start="0" data-duration="${duration}" data-track-index="1"><div id="ring-stage"><div id="ring-fill"></div></div></div>` : ''
  const animation = avatar ? `
    tl.fromTo('#ring-fill',{'--ring-progress':'0%'},{'--ring-progress':'100%',duration:2.05,ease:'power1.inOut'},.15);
    tl.fromTo('#ring-stage',{scale:1,opacity:1,filter:'blur(0px)'},{scale:1.10,opacity:0,filter:'blur(16px)',duration:.65,ease:'power2.in'},2.35);
    tl.fromTo('#rig',{opacity:0,scale:.86,y:18},{opacity:1,scale:1,y:0,duration:.65,ease:'back.out(1.3)'},2.55);
    ${handWave(3.0)}${wink(3.75)}
    tl.to('#rig',{opacity:0,scale:.96,duration:.45,ease:'power2.in'},6.0);
    tl.set('#ring-fill',{'--ring-progress':'0%'},6.45);
    tl.fromTo('#ring-stage',{opacity:0,scale:1,filter:'blur(0px)'},{opacity:1,duration:.4,immediateRender:false},6.5);
  ` : stickerAnimation(emotion)
  const scene = `<template>
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
  <style>${sharedCSS}
    html,body{width:${size}px;height:${size}px}
    @property --ring-progress{syntax:'<percentage>';inherits:false;initial-value:0%}
    #ground{background:radial-gradient(ellipse at 38% 28%,#263b1c,#101b13 65%,#0c140f)}
    #ring-stage{position:absolute;inset:18.75%;transform-origin:50% 50%}
    #ring-fill{position:absolute;inset:0;border-radius:50%;--ring-progress:0%;
      background:conic-gradient(from 0deg,#c5e84e 0 var(--ring-progress),#34422b var(--ring-progress) 100%);
      -webkit-mask:radial-gradient(farthest-side,transparent 93%,#fff 94%);mask:radial-gradient(farthest-side,transparent 93%,#fff 94%)}
    ${avatar ? '#rig{opacity:0}' : ''}
  </style>
  <div id="root" data-composition-id="${id}" data-duration="${duration}" data-fps="${avatar ? 60 : 30}" data-width="${size}" data-height="${size}">
    ${ring}${character(emotion, duration)}
  </div><script>
    const tl=gsap.timeline({paused:true});
    ${animation}
    window.__timelines=window.__timelines||{};window.__timelines['${id}']=tl;
  </script></template>`
  const index = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${id}</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>html,body{margin:0;width:${size}px;height:${size}px;background:transparent;overflow:hidden}</style></head><body>
    <div id="main" data-composition-id="main" data-start="0" data-duration="${duration}" data-fps="${avatar ? 60 : 30}" data-width="${size}" data-height="${size}">
    <div id="${id}" class="clip" data-composition-id="${id}" data-composition-src="compositions/scene.html" data-start="0" data-duration="${duration}" data-width="${size}" data-height="${size}" data-track-kind="graphics"></div>
    </div><script>window.__timelines=window.__timelines||{};window.__timelines.main=gsap.timeline({paused:true});</script></body></html>`
  return { index, scene }
}

function stickerAnimation(emotion) {
  if (emotion === 'rest') return `
    tl.fromTo('#rig',{scaleX:1,scaleY:1,y:0},{scaleX:1.018,scaleY:.985,y:2,duration:1.4,ease:'sine.inOut'},0)
      .to('#rig',{scaleX:1,scaleY:1,y:0,duration:1.4,ease:'sine.inOut'},1.4);
      tl.to('#arm-left',{rotation:2,duration:1.4,ease:'sine.inOut'},0).to('#arm-left',{rotation:0,duration:1.4,ease:'sine.inOut'},1.4);`
  if (emotion === 'sad') return `
    tl.fromTo('#rig',{rotation:0,y:0},{rotation:-3,y:3,duration:.75,ease:'sine.inOut'},.1)
      .to('#rig',{rotation:0,y:0,duration:1.25,ease:'sine.inOut'},1.4);
      tl.to('#arm-right',{rotation:8,duration:1.0,ease:'sine.inOut'},.2).to('#arm-right',{rotation:0,duration:1.2,ease:'sine.inOut'},1.2);${wink(1.05, true)}`
  if (emotion === 'celebrate') return `
    tl.to('#rig',{scaleX:1.025,scaleY:.95,duration:.14},.2)
      .to('#rig',{y:-24,scaleX:.98,scaleY:1.025,duration:.28,ease:'power2.out'},.34)
      .to('#rig',{y:0,scaleX:1.02,scaleY:.97,duration:.3,ease:'power2.in'},.62)
      .to('#rig',{scaleX:1,scaleY:1,duration:.25,ease:'back.out(1.2)'},.92)
      .to('#rig',{rotation:3,duration:.25,ease:'sine.inOut'},1.5)
      .to('#rig',{rotation:-2,duration:.4,ease:'sine.inOut'},1.75)
      .to('#rig',{rotation:0,duration:.4,ease:'sine.inOut'},2.15);
      tl.to('#arm-left',{rotation:52,duration:.55,ease:'power2.out'},.3).to('#arm-left',{rotation:38,duration:.35,ease:'sine.inOut'},.85).to('#arm-left',{rotation:49,duration:.35,ease:'sine.inOut'},1.2).to('#arm-left',{rotation:0,duration:.7,ease:'power2.inOut'},1.65);
      ${handWave(.2)}`
  if (emotion === 'workout-done') return `
    tl.to('#rig',{y:-10,rotation:-4,duration:.3,ease:'power2.out'},.25)
      .to('#rig',{y:0,rotation:3,duration:.4,ease:'sine.inOut'},.55)
      .to('#rig',{rotation:0,duration:.5,ease:'sine.inOut'},.95);${handWave(.15)}${wink(1.5)}`
  if (emotion === 'encouraging') return `
    tl.to('#rig',{rotation:-3,y:-3,duration:.35,ease:'sine.inOut'},.15)
      .to('#rig',{rotation:2,y:0,duration:.5,ease:'sine.inOut'},.5)
      .to('#rig',{rotation:0,duration:.5,ease:'sine.inOut'},1);${handWave(.2)}${wink(1.65)}`
  if (emotion === 'calm') return `
    tl.fromTo('#rig',{scale:1},{scale:1.018,duration:1.4,ease:'sine.inOut'},0)
      .to('#rig',{scale:1,duration:1.4,ease:'sine.inOut'},1.4);
      tl.to('#arm-right',{rotation:-26,duration:.65,ease:'sine.inOut'},.3).to('#arm-right',{rotation:0,duration:.85,ease:'sine.inOut'},1.4);${wink(1.05, true)}`
  return `
    tl.to('#rig',{y:-8,duration:.4,ease:'sine.out'},.2)
      .to('#rig',{y:0,duration:.5,ease:'sine.inOut'},.6);${handWave(.15)}${wink(1.4)}`
}

function handWave(at) {
  return `tl.to('#arm-right',{rotation:-66,duration:.5,ease:'power2.inOut'},${at})
    .to('#arm-right',{rotation:-48,duration:.24,ease:'sine.inOut'},${at + .5})
    .to('#arm-right',{rotation:-73,duration:.26,ease:'sine.inOut'},${at + .74})
    .to('#arm-right',{rotation:-49,duration:.27,ease:'sine.inOut'},${at + 1})
    .to('#arm-right',{rotation:-64,duration:.25,ease:'sine.inOut'},${at + 1.27})
    .to('#arm-right',{rotation:0,duration:.65,ease:'power2.inOut'},${at + 1.52});`
}

function prepare(folder, options) {
  mkdirSync(resolve(folder, 'assets'), { recursive: true })
  mkdirSync(resolve(folder, 'compositions'), { recursive: true })
  for (const name of new Set(['white', 'white-body-base', 'face-base', options.emotion])) {
    copyFileSync(resolve(repo, `frontend/public/images/mascot/nex-${name}.png`), resolve(folder, `assets/nex-${name}.png`))
  }
  const { index, scene } = html(options)
  writeFileSync(resolve(folder, 'index.html'), index)
  writeFileSync(resolve(folder, 'compositions/scene.html'), scene)
  writeFileSync(resolve(folder, 'hyperframes.json'), JSON.stringify({ authoringSkill: 'hyperframes' }, null, 2))
}
prepare(project, { size: 960, duration: 7, emotion: 'white', avatar: true })
for (const emotion of emotions) {
  rmSync(resolve(project, `sticker-${emotion}.html`), { force: true }) // legacy files from this generator only
  prepare(resolve(repo, 'tools/nex-stickers', emotion), { size: 512, duration: 2.8, emotion })
}
console.log(`Prepared ${project}: avatar (7 s, 960×960, 60 fps), seven stickers (2.8 s, 512×512, 30 fps).`)

// Review the actual exported files on dark and light backgrounds, outside the app's UI.
const preview = resolve(repo, 'tools/nex-motion-preview')
mkdirSync(resolve(preview, 'media'), { recursive: true })
const labels = ['Привет', 'Празднуем', 'Поддержка', 'Спокойствие', 'Грусть', 'Сон', 'После тренировки']
const tiles = emotions.map((emotion, index) => `<article><video src="media/${emotion}.webm" autoplay muted loop playsinline controls></video><h2>${labels[index]}</h2><a href="media/${emotion}.webm" download>Скачать стикер</a></article>`).join('')
writeFileSync(resolve(preview, 'index.html'), `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>NEX — анимации для Telegram</title><style>
*{box-sizing:border-box}body{margin:0;background:#0e1510;color:#eef5e9;font:16px system-ui,sans-serif;padding:28px;max-width:1140px;margin:auto}h1{font-size:30px;margin:0 0 8px}p{color:#a9b6a5;line-height:1.5}a{color:#c5e84e;font-size:14px}button{border:1px solid #5b7133;border-radius:16px;padding:12px 18px;background:#25361b;color:#e5f5d7;font:inherit;cursor:pointer}.hero{display:grid;grid-template-columns:minmax(220px,420px) 1fr;gap:30px;align-items:center;margin:24px 0 32px}.hero video{width:100%;border-radius:50%}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}article{background:#19231b;border:1px solid #34452e;border-radius:24px;padding:14px}article video{width:100%;display:block;border-radius:16px;background:#263421}article h2{font-size:16px;margin:12px 0 8px}.light article video{background:#e6ebdf}section{margin:20px 0}small{color:#a9b6a5}@media(max-width:650px){body{padding:18px}.hero{grid-template-columns:1fr}.hero video{max-width:300px;margin:auto}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}h1{font-size:26px}}@media(prefers-reduced-motion:reduce){video{scroll-behavior:auto}}</style></head><body>
<h1>NEX — живой в Telegram</h1><p>Наш персонаж и исходные глаза. Без смены картинок.</p>
<section class="hero"><video src="media/avatar.mp4" autoplay muted loop playsinline controls></video><div><h2>Аватарка</h2><p>Кольцо заполняется → растворяется → появляется NEX и подмигивает.</p><a href="media/avatar.mp4" download>Скачать видеоаватарку</a><p><small>Это готовые видеофайлы. Обновление самого Telegram-бота происходит после его перезапуска.</small></p></div></section>
<section><button onclick="document.body.classList.toggle('light')">Сменить фон стикеров</button></section><div class="grid">${tiles}</div></body></html>`)
// Run --preview-media after rendering; no raster assets are modified.
if (process.argv.includes('--preview-media')) {
  copyFileSync(resolve(repo, 'backend/bot/assets/avatar.mp4'), resolve(preview, 'media/avatar.mp4'))
  for (const emotion of emotions) copyFileSync(resolve(repo, `backend/bot/assets/stickers/${emotion}.webm`), resolve(preview, `media/${emotion}.webm`))
}
