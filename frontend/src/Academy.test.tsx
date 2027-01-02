import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Academy from './Academy'
import { api } from './telegram'
const identity=vi.hoisted(()=>({id:101}))
vi.mock('./telegram',()=>({get tgUser(){return {id:identity.id}},api:vi.fn(),postJson:(body:unknown)=>({method:'POST',body:JSON.stringify(body)})}))
vi.mock('./Mascot',()=>({Mascot:()=>null}))
vi.mock('./mascotSkins',()=>({readMascotSkin:()=>({id:'original'}),mascotImage:()=>'/images/nex/white/idle-still.webp'}))
const courses=[{id:'nutrition',title:'Что такое калории?',short:'Питание',description:'Энергия пищи',badge:'Осознанное питание',target:'food',badge_earned:false,completed_on:null,lessons:[],mastered_count:0,exam_available:false,reward:5},{id:'training',title:'Зачем тренироваться?',short:'Тренировки',description:'Как меняется тело',badge:'Разумная нагрузка',target:'workouts',badge_earned:false,lessons:[],mastered_count:0,exam_available:false,reward:5},{id:'recovery',title:'Как восстанавливаться?',short:'Восстановление',description:'Нагрузка и отдых',badge:'Баланс',target:'home',badge_earned:false,lessons:[],mastered_count:0,exam_available:false,reward:5}]
const state={enabled:true,version:'v2',review_status:'draft_expert_review_required',completed_count:0,all_badges:false,courses,due:[]}
const guide={course_id:'nutrition',version:'v2',mode:'standard',title:'Что такое калории?',subtitle:'Энергия пищи',intro:'Энергия нужна даже во сне.',sections:[{id:'energy',heading:'Куда уходит энергия',paragraphs:['Дыхание и движение.'],figure:'energy'},{id:'label',heading:'Этикетка',paragraphs:['На 100 г.'],figure:'label'}],nex:'Не оценивай себя числами.',takeaway:'Смотри на рацион целиком.',sources:[]}
const qs=[{id:'p1',prompt:'Вопрос один',options:[{id:'a',text:'Первый'},{id:'b',text:'Другой'}],safety_critical:false},{id:'p2',prompt:'Вопрос два',options:[{id:'a',text:'Второй'},{id:'b',text:'Неверно'}],safety_critical:true}]
const feedback=qs.map(q=>({id:q.id,prompt:q.prompt,correct:true,correct_choice:q.options[0].text,explanation:'Разбор',safety_critical:q.safety_critical}))
const props={onBack:()=>{},onEconomyChanged:()=>{}}
beforeEach(()=>{identity.id=101;localStorage.clear();sessionStorage.clear();vi.clearAllMocks();vi.spyOn(window,'scrollTo').mockImplementation(()=>{})})
afterEach(()=>{cleanup();vi.restoreAllMocks()})

it('opens one continuous calories guide directly, with illustrations, no mandatory lesson inventory',async()=>{
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?guide:Promise.reject(Error(path)))
 render(<Academy {...props}/>)
 fireEvent.click(await screen.findByRole('button',{name:'Уроки'}))
 fireEvent.click(await screen.findByRole('button',{name:/Что такое калории/}))
 expect(await screen.findByText('Энергия нужна даже во сне.')).toBeTruthy()
 expect(screen.getByText('Куда уходит энергия')).toBeTruthy()
 expect(screen.getByText('Этикетка')).toBeTruthy()
 expect(screen.queryByText(/3–6 минут|0 из 5|Начать практику/)).toBeNull()
 expect(screen.getByRole('button',{name:/Проверить знания/})).toBeTruthy()
})
it('interactive label uses a fictional package and updates arithmetic without a mandatory task',async()=>{
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?{...guide,mode:path.includes('gentle')?'gentle':'standard'}:Promise.reject(Error(path)))
 render(<Academy {...props} entryCourse="nutrition"/>)
 await screen.findByText('Энергия нужна даже во сне.')
 const slider=screen.getByRole('slider',{name:/Масса порции/})
 fireEvent.change(slider,{target:{value:'150'}})
 expect(screen.getByText('360')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Без подсчёта калорий'}))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Без подсчёта калорий'}).getAttribute('aria-pressed')).toBe('true'))
 expect(screen.getByText('6')).toBeTruthy()
})
it('sends one direct exam to server, trusts verdict and awards only server-confirmed result',async()=>{
 const changed=vi.fn(),back=vi.fn()
 vi.mocked(api).mockImplementation(async(path,init)=>{
  if(path==='/api/academy')return state
  if(path.includes('/guides/'))return guide
  if(path==='/api/academy/exams/start'){expect(JSON.parse(String(init?.body))).toEqual({course_id:'nutrition',mode:'standard',guide:true});return {attempt_id:'exam1',course_id:'nutrition',mode:'standard',version:'v2',questions:qs}}
  if(path.endsWith('/submit'))return {passed:true,score:2,total:2,feedback,awarded:5,state,economy:{available:5,pending:5},course_id:'nutrition',safety_passed:true}
  throw Error(path)
 })
 render(<Academy entryCourse="nutrition" onBack={back} onEconomyChanged={changed}/>)
 fireEvent.click(await screen.findByRole('button',{name:/Проверить знания/}))
 fireEvent.click(await screen.findByRole('radio',{name:'Первый'}))
 expect((screen.getByRole('button',{name:'Проверить ответы'}) as HTMLButtonElement).disabled).toBe(true)
 fireEvent.click(screen.getByRole('radio',{name:'Второй'}));fireEvent.click(screen.getByRole('button',{name:'Проверить ответы'}))
 expect(await screen.findByText('+5 алмазов')).toBeTruthy()
 expect(changed).toHaveBeenCalledWith({available:5,pending:5})
 fireEvent.click(screen.getByRole('button',{name:'Выйти из Академии'}));expect(back).toHaveBeenCalledTimes(1)
})
it('keeps preferred mode and exact reading position after close/reopen; different owner starts clean',async()=>{
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?{...guide,mode:path.includes('gentle')?'gentle':'standard'}:Promise.reject(Error(path)))
 let view=render(<Academy {...props} entryCourse="nutrition"/>)
 fireEvent.click(await screen.findByRole('button',{name:'Без подсчёта калорий'}))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Без подсчёта калорий'}).getAttribute('aria-pressed')).toBe('true'))
 const dialog=screen.getByRole('dialog');dialog.scrollTop=450;fireEvent.scroll(dialog);fireEvent.click(screen.getByRole('button',{name:'Выйти из Академии'}));view.unmount()
 view=render(<Academy {...props}/>)
 fireEvent.click(await screen.findByRole('button',{name:/Продолжить обучение/}))
 expect(await screen.findByText('Энергия нужна даже во сне.')).toBeTruthy()
 expect(screen.getByRole('dialog').scrollTop).toBe(450)
 expect(screen.getByRole('button',{name:'Без подсчёта калорий'}).getAttribute('aria-pressed')).toBe('true')
 view.unmount();identity.id=202
 render(<Academy {...props} entryCourse="nutrition"/>)
 expect((await screen.findByRole('button',{name:'С расчётом калорий'})).getAttribute('aria-pressed')).toBe('true')
 expect(screen.getByRole('dialog').scrollTop).toBe(0)
})
it('restores draft for exact owner/version/attempt only and uses current server options',async()=>{
 let attempt='exam1',version='v2'
 vi.mocked(api).mockImplementation(async(path)=>{
  if(path==='/api/academy')return {...state,version}
  if(path.includes('/guides/'))return {...guide,version}
  if(path==='/api/academy/exams/start')return {attempt_id:attempt,course_id:'nutrition',mode:'standard',version,questions:qs}
  throw Error(path)
 })
 const open=async()=>{let v=render(<Academy {...props} entryCourse="nutrition"/>);fireEvent.click(await screen.findByRole('button',{name:/Проверить знания/}));await screen.findByRole('radio',{name:'Первый'});return v}
 let view=await open();fireEvent.click(screen.getByRole('radio',{name:'Первый'}));view.unmount()
 view=render(<Academy {...props}/>);fireEvent.click(await screen.findByRole('button',{name:/Продолжить обучение/}))
 expect((await screen.findByRole('radio',{name:'Первый'}) as HTMLInputElement).checked).toBe(true);view.unmount()
 identity.id=202;view=await open();expect((screen.getByRole('radio',{name:'Первый'}) as HTMLInputElement).checked).toBe(false);view.unmount()
 identity.id=101;view=await open();expect((screen.getByRole('radio',{name:'Первый'}) as HTMLInputElement).checked).toBe(true);view.unmount()
 attempt='exam2';view=await open();expect((screen.getByRole('radio',{name:'Первый'}) as HTMLInputElement).checked).toBe(false)
 fireEvent.click(screen.getByRole('radio',{name:'Первый'}));view.unmount()
 version='v3';view=await open();expect((screen.getByRole('radio',{name:'Первый'}) as HTMLInputElement).checked).toBe(false)
})
it('clearly handles unavailable server without inventing a reward',async()=>{
 vi.mocked(api).mockRejectedValue(new Error('Нет связи'))
 render(<Academy {...props}/>)
 expect((await screen.findByRole('alert')).textContent).toContain('Нет связи')
 expect(screen.queryByText('+5 алмазов')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Повторить загрузку'}))
 await waitFor(()=>expect(api).toHaveBeenCalledTimes(2))
})
it('consolidates the existing searchable FAQ into Academy and returns to the three guides',async()=>{
 vi.mocked(api).mockImplementation(async(path)=>{
  if(path==='/api/academy')return state
  if(path==='/api/faq')return {topics:[{id:'gym',title:'Тренировки'}],items:[{id:510,topic:'gym',q:'Как прогрессировать?',a:'Сравни похожие занятия.',src:'ACSM',src_url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/'}]}
  throw Error(path)
 })
 render(<Academy {...props}/>)
 fireEvent.click(await screen.findByRole('button',{name:/Частые вопросы/}))
 fireEvent.click(await screen.findByRole('button',{name:'Тренировки'}))
 fireEvent.click(screen.getByRole('button',{name:'Как прогрессировать?'}))
 expect(await screen.findByText('Сравни похожие занятия.')).toBeTruthy()
 expect(screen.getByRole('link',{name:'ACSM'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад'}))
 expect(await screen.findByRole('button',{name:'Уроки'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Уроки'}))
 expect(await screen.findByRole('button',{name:'Что такое калории?'})).toBeTruthy()
})

it('opens a contextual FAQ answer directly inside Academy and returns to its originating screen',async()=>{
 const back=vi.fn()
 vi.mocked(api).mockImplementation(async(path)=>{
  if(path==='/api/academy')return state
  if(path==='/api/faq')return {topics:[{id:'gym',title:'Тренировки'},{id:'sleep',title:'Сон'}],items:[{id:510,topic:'gym',q:'Как прогрессировать?',a:'Сравни похожие занятия.'},{id:2,topic:'gym',q:'Другой вопрос',a:'Другой текст.'},{id:3,topic:'sleep',q:'Как спать?',a:'Совет.'}]}
  throw Error(path)
 })
 render(<Academy {...props} onBack={back} entryFaq={{topic:'gym',questionId:510,contextual:true}}/>)
 expect(await screen.findByText('Сравни похожие занятия.')).toBeTruthy()
 expect(screen.getByRole('button',{name:'Как прогрессировать?'}).getAttribute('aria-expanded')).toBe('true')
 expect(screen.getByRole('button',{name:'Другой вопрос'}).getAttribute('aria-expanded')).toBe('false')
 expect(screen.queryByText('Как спать?')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Назад'}));expect(back).toHaveBeenCalledOnce()
})

it('shows a contextual NEX illustration within the article rather than only in its title poster',async()=>{
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?guide:Promise.reject(Error(path)))
 render(<Academy {...props} entryCourse="nutrition"/>)
 await screen.findByText('Энергия нужна даже во сне.')
 expect(screen.getByRole('img',{name:/NEX собирает простую еду/})).toBeTruthy()
 expect(screen.getByRole('img',{name:/NEX и кухонные весы/})).toBeTruthy()
 expect(screen.getByText('Доступные продукты и немного подготовки упрощают выбор еды.')).toBeTruthy()
 expect(screen.getByRole('slider',{name:/Масса порции/})).toBeTruthy()
})

it('offers a practical decision with immediate explanation and no exam or reward request',async()=>{
 const changed=vi.fn()
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?{...guide,sections:[{...guide.sections[0],bullets:[{title:'Проверь контекст',text:'Не делай вывод по одной цифре.'}],practice:{title:'Что выберешь?',situation:'У тебя две свободные паузы на неделе.',options:[{id:'a',text:'Распределю работу',feedback:'Это позволяет повторять нагрузку.'},{id:'b',text:'Сделаю всё сразу',feedback:'Не обязательно складывать всё в один день.'}]}}]}:Promise.reject(Error(path)))
 render(<Academy {...props} entryCourse="nutrition" onEconomyChanged={changed}/>)
 expect(await screen.findByText('Проверь контекст')).toBeTruthy()
 fireEvent.click(screen.getByRole('radio',{name:'Сделаю всё сразу'}))
 expect(screen.getByRole('status').textContent).toContain('Не обязательно складывать всё')
 fireEvent.click(screen.getByRole('radio',{name:'Распределю работу'}))
 expect(screen.getByRole('status').textContent).toContain('Это позволяет')
 expect(changed).not.toHaveBeenCalled()
 expect(vi.mocked(api).mock.calls.every(([path])=>!String(path).includes('/exams/'))).toBe(true)
})

it('resets only stale reading pixels after a layout change while keeping the selected guide and mode',async()=>{
 const original={...guide,reading_revision:'editorial-v1'}
 let current=original
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?{...current,mode:path.includes('gentle')?'gentle':'standard'}:Promise.reject(Error(path)))
 let view=render(<Academy {...props} entryCourse="nutrition"/>)
 fireEvent.click(await screen.findByRole('button',{name:'Без подсчёта калорий'}))
 await waitFor(()=>expect(screen.getByRole('button',{name:'Без подсчёта калорий'}).getAttribute('aria-pressed')).toBe('true'))
 const dialog=screen.getByRole('dialog');dialog.scrollTop=450;fireEvent.scroll(dialog)
 fireEvent.click(screen.getByRole('button',{name:'Выйти из Академии'}));view.unmount()
 current={...original,reading_revision:'editorial-v2'}
 view=render(<Academy {...props}/>)
 fireEvent.click(await screen.findByRole('button',{name:/Продолжить обучение/}))
 await screen.findByText('Энергия нужна даже во сне.')
 expect(screen.getByRole('dialog').scrollTop).toBe(0)
 expect(screen.getByRole('button',{name:'Без подсчёта калорий'}).getAttribute('aria-pressed')).toBe('true')
})

const discoveryGuide={...guide,course_id:'training',title:'Тело, которое не подводит',sections:[{id:'function',heading:'Форма — больше, чем внешность',paragraphs:['Форма шире внешности.'],figure:'trainingTypes',bullets:[{title:'Сила',text:'Мышцы справляются с сопротивлением.'},{title:'Выносливость',text:'Дольше поддерживать работу.'},{title:'Здоровье',text:'Регулярное движение может помочь самочувствию.'}]},{id:'safety',heading:'Безопасность',paragraphs:['Не тренируйся через резкую боль.'],bullets:[{title:'Тревожный сигнал',text:'Срочно обратись за помощью при внезапной боли в груди.'}]}]}
it('discovers strength, endurance and health one tap at a time, without hiding safety or earning rewards',async()=>{
 const changed=vi.fn()
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?discoveryGuide:Promise.reject(Error(path)))
 render(<Academy {...props} entryCourse="training" onEconomyChanged={changed}/>)
 const strength=await screen.findByRole('button',{name:'Сила'})
 expect(screen.queryByRole('button',{name:'Выносливость'})).toBeNull()
 expect(screen.queryByText('Мышцы справляются с сопротивлением.')).toBeNull()
 expect(screen.getByText(/Срочно обратись за помощью/)).toBeTruthy()
 fireEvent.click(strength)
 expect(screen.getByText('Мышцы справляются с сопротивлением.')).toBeTruthy()
 expect(screen.queryByRole('button',{name:'Здоровье'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Выносливость'}))
 expect(screen.getByText('Дольше поддерживать работу.')).toBeTruthy()
 expect(screen.getByText('Мышцы справляются с сопротивлением.')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Здоровье'}))
 expect(screen.getByText('Регулярное движение может помочь самочувствию.')).toBeTruthy()
 expect(screen.getByText('3 из 3')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Сила'}))
 expect(screen.getByText('Мышцы справляются с сопротивлением.')).toBeTruthy()
 expect(screen.getByRole('button',{name:'Здоровье'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Сила'}))
 expect(screen.getByText('Мышцы справляются с сопротивлением.')).toBeTruthy()
 expect(screen.getByText('Дольше поддерживать работу.')).toBeTruthy()
 expect(screen.getByText('Регулярное движение может помочь самочувствию.')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Ещё раз ↺'}))
 expect(screen.queryByRole('button',{name:'Выносливость'})).toBeNull()
 expect(screen.getByText('0 из 3')).toBeTruthy()
 expect(changed).not.toHaveBeenCalled()
 expect(vi.mocked(api).mock.calls.every(([path])=>!String(path).includes('/exams/'))).toBe(true)
})
it('keeps the explored chain after reopen for the same owner, but not another person',async()=>{
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?state:path.includes('/guides/')?discoveryGuide:Promise.reject(Error(path)))
 let view=render(<Academy {...props} entryCourse="training"/>)
 fireEvent.click(await screen.findByRole('button',{name:'Сила'}))
 fireEvent.click(screen.getByRole('button',{name:'Выносливость'}))
 view.unmount()
 view=render(<Academy {...props} entryCourse="training"/>)
 expect(await screen.findByRole('button',{name:'Здоровье'})).toBeTruthy()
 expect(screen.getByText('Мышцы справляются с сопротивлением.')).toBeTruthy()
 expect(screen.getByText('Дольше поддерживать работу.')).toBeTruthy()
 view.unmount();identity.id=202
 render(<Academy {...props} entryCourse="training"/>)
 await screen.findByRole('button',{name:'Сила'})
 expect(screen.queryByRole('button',{name:'Выносливость'})).toBeNull()
})

it('has three separate academy destinations, scales lesson categories, and preserves the catalogue navigation',async()=>{
 const next={...state,courses:[...courses,{...courses[1],id:'training-mobility',title:'Мобильность'}]}
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?next:path.includes('/guides/')?{...discoveryGuide,outcomes:['Развивать силу','Замечать прогресс','Выбирать подходящий план']}:Promise.reject(Error(path)))
 render(<Academy {...props}/>)
 expect(await screen.findByRole('button',{name:'Уроки'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'Частые вопросы'})).toBeTruthy()
 expect(screen.getByRole('button',{name:'Мои знания'})).toBeTruthy()
 expect(screen.queryByRole('button',{name:'Мобильность'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Уроки'}))
 expect(screen.getByRole('button',{name:'Мобильность'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Тренировки'}))
 expect(screen.queryByRole('button',{name:'Что такое калории?'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'Зачем тренироваться?'}))
 expect(await screen.findByRole('region',{name:'Чему ты научишься'})).toBeTruthy()
 expect(screen.getByText('Развивать силу')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад'}))
 expect(screen.getByRole('button',{name:'Мобильность'})).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Назад'}))
 fireEvent.click(screen.getByRole('button',{name:'Мои знания'}))
 expect(screen.getByRole('heading',{name:'Знаки навыков'})).toBeTruthy()
 expect(screen.getByRole('button',{name:/К урокам/})).toBeTruthy()
})

it('orders unfinished course sections ahead of completed, recommends only first unfinished and preserves category filtering',async()=>{
 const mixed={...state,completed_count:1,courses:courses.map(c=>c.id==='training'?{...c,badge_earned:true,completed_on:'2026-12-31'}:c)}
 vi.mocked(api).mockImplementation(async(path)=>path==='/api/academy'?mixed:Promise.reject(Error(path)))
 render(<Academy {...props}/>)
 fireEvent.click(await screen.findByRole('button',{name:'Уроки'}))
 const incomplete=screen.getByRole('region',{name:'Незавершённые уроки'}),complete=screen.getByRole('region',{name:'Завершённые уроки'})
 expect(incomplete.compareDocumentPosition(complete)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
 expect(screen.queryByText('РЕКОМЕНДУЕМ')).toBeNull()
 expect(incomplete.querySelector('[aria-description="Рекомендуемый следующий урок"]')?.getAttribute('aria-label')).toBe('Как восстанавливаться?')
 expect(complete.querySelector('.guide-poster-completed')).toBeTruthy()
 fireEvent.click(screen.getByRole('button',{name:'Тренировки'}))
 expect(screen.queryByRole('region',{name:'Незавершённые уроки'})).toBeNull()
 expect(screen.getByRole('region',{name:'Завершённые уроки'})).toBeTruthy()
})
it('uses a vector selected tick and separates incorrect review from correct answers without awarding on retry',async()=>{
 const wrong=[feedback[0],{...feedback[1],correct:false,explanation:'Разбор ошибки'}]
 const changed=vi.fn()
 vi.mocked(api).mockImplementation(async(path)=>{
  if(path==='/api/academy')return state
  if(path.includes('/guides/'))return guide
  if(path.endsWith('/start'))return {attempt_id:'exam1',course_id:'nutrition',mode:'standard',version:'v2',questions:qs}
  if(path.endsWith('/submit'))return {passed:false,score:1,total:2,feedback:wrong,awarded:0,state,safety_passed:false}
  throw Error(path)
 })
 render(<Academy {...props} entryCourse="nutrition" onEconomyChanged={changed}/>)
 fireEvent.click(await screen.findByRole('button',{name:/Проверить знания/}))
 const radio=await screen.findByRole('radio',{name:'Первый'})
 fireEvent.click(radio)
 expect(radio.closest('label')?.querySelector('.academy-choice svg path')?.getAttribute('d')).toBe('M5 12l4.5 4.5L19 7')
 fireEvent.click(screen.getByRole('radio',{name:'Неверно'}));fireEvent.click(screen.getByRole('button',{name:'Проверить ответы'}))
 const review=await screen.findByRole('region',{name:'Разбор ответов'})
 expect(review.querySelectorAll('article')[0].textContent).toContain('Вопрос два')
 expect(review.querySelector('details')?.open).toBe(false)
 expect(review.querySelector('details')?.textContent).toContain('Разбор')
 expect(screen.queryByText('+5 алмазов')).toBeNull()
 expect(changed).not.toHaveBeenCalled()
 expect(screen.getByRole('button',{name:/Новая попытка/})).toBeTruthy()
})
it('shows existing earned medal without a second payout animation',async()=>{
 vi.mocked(api).mockImplementation(async(path)=>{
  if(path==='/api/academy')return state
  if(path.includes('/guides/'))return guide
  if(path.endsWith('/start'))return {attempt_id:'exam1',course_id:'nutrition',mode:'standard',version:'v2',questions:qs}
  if(path.endsWith('/submit'))return {passed:true,score:2,total:2,feedback,awarded:0,state,safety_passed:true}
  throw Error(path)
 })
 render(<Academy {...props} entryCourse="nutrition"/>)
 fireEvent.click(await screen.findByRole('button',{name:/Проверить знания/}))
 fireEvent.click(await screen.findByRole('radio',{name:'Первый'}));fireEvent.click(screen.getByRole('radio',{name:'Второй'}));fireEvent.click(screen.getByRole('button',{name:'Проверить ответы'}))
 const medal=await screen.findByRole('region',{name:'Награда уже получена'})
 expect(medal.querySelector('.academy-emblem--award-nutrition')).toBeTruthy()
 expect(medal.classList.contains('newly-earned')).toBe(false)
 expect(screen.queryByText('+5 алмазов')).toBeNull()
})
