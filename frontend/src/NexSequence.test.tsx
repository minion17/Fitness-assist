import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NexSequence from './NexSequence'

const names=['Круг','Треугольник','Квадрат','Ромб'] as const
const begin=()=>fireEvent.click(screen.getByRole('button',{name:'Начать игру'}))
const hide=()=>fireEvent.click(screen.getByRole('button',{name:'Скрыть и повторить'}))
const visible=()=>within(screen.getByRole('list',{name:'Последовательность для запоминания'})).getAllByRole('listitem').map(li=>{
  const label=li.getAttribute('aria-label')??''
  return names.findIndex(name=>label.includes(name))+1
})
const press=(key:number)=>fireEvent.keyDown(window,{key:String(key)})
const tap=(key:number)=>fireEvent.click(screen.getByRole('button',{name:new RegExp(names[key-1])}))
const finish=()=>fireEvent.click(screen.getByRole('button',{name:'Итоги серии'}))
const advance=()=>fireEvent.click(screen.getByRole('button',{name:'Следующий раунд'}))
beforeEach(()=>vi.spyOn(window,'scrollTo').mockImplementation(()=>{}))
afterEach(()=>{cleanup();vi.restoreAllMocks()})

describe('NEX Sequence',()=>{
  it('starts on intentional tap, supports leaving with Nextly back controls',()=>{
    const back=vi.fn()
    render(<NexSequence onBack={back}/>)
    expect(screen.getByRole('heading',{name:'NEX Последовательность'})).toBeTruthy()
    expect(screen.queryByRole('list',{name:'Последовательность для запоминания'})).toBeNull()
    fireEvent.click(screen.getByRole('button',{name:'Назад'}))
    expect(back).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(window,{key:'Escape'})
    expect(back).toHaveBeenCalledTimes(2)
    begin()
    expect(visible()).toHaveLength(3)
  })

  it('conceals the target only on the explicit ready action and accepts all four touch keys',()=>{
    render(<NexSequence onBack={()=>{}}/>)
    begin()
    const symbols=visible()
    expect(symbols.every(k=>k>=1&&k<=4)).toBe(true)
    expect(new Set(symbols).size).toBeGreaterThan(1)
    press(symbols[0])
    expect(visible()).toEqual(symbols)
    hide()
    expect(screen.queryByRole('list',{name:'Последовательность для запоминания'})).toBeNull()
    for(const name of names)expect(screen.getByRole('button',{name:new RegExp(name)})).toBeTruthy()
    tap(symbols[0]);tap(symbols[1]);tap(symbols[2])
    expect(screen.getByRole('heading',{name:'Раунд завершён'})).toBeTruthy()
    expect(screen.getByText('3 / 3')).toBeTruthy()
  })

  it('awards only the correct prefix, reveals the answer after a mistake and rejects extra input',()=>{
    render(<NexSequence onBack={()=>{}}/>)
    begin();const symbols=visible();hide();press(symbols[0])
    const wrong=symbols[1]===1?2:1
    press(wrong);press(symbols[1]);press(symbols[2])
    expect(screen.getByText('1 / 3')).toBeTruthy()
    expect(screen.getByRole('list',{name:'Правильная последовательность'})).toBeTruthy()
    expect(screen.getByText('Первый неверный сигнал: 2-й')).toBeTruthy()
    advance();expect(visible()).toHaveLength(4)
  })

  it('scores 25/25 across five increasing rounds using keyboard and touch, then resets',()=>{
    render(<NexSequence onBack={()=>{}}/>)
    begin()
    for(let i=0;i<5;i++){
      const values=visible()
      expect(values).toHaveLength(i+3)
      hide()
      values.forEach((v,j)=>j%2===0?press(v):tap(v))
      expect(screen.getByText(`${values.length} / ${values.length}`)).toBeTruthy()
      if(i<4)advance()
    }
    finish()
    expect(screen.getByRole('heading',{name:'Серия завершена'})).toBeTruthy()
    expect(screen.getByText('25 / 25')).toBeTruthy()
    expect(screen.queryByRole('button',{name:'Следующий раунд'})).toBeNull()
    expect(screen.getByText('0 XP · 0 алмазов')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'Сыграть снова'}))
    expect(visible()).toHaveLength(3)
    expect(screen.getByRole('group',{name:'Очки серии'}).textContent).toBe('0 / 25')
  })

  it('ignores repeated, modified, and composing key presses and only accepts active input',()=>{
    render(<NexSequence onBack={()=>{}}/>)
    begin();const symbols=visible();hide()
    fireEvent.keyDown(window,{key:String(symbols[0]),repeat:true})
    fireEvent.keyDown(window,{key:String(symbols[0]),ctrlKey:true})
    fireEvent.keyDown(window,{key:String(symbols[0]),isComposing:true})
    fireEvent.keyDown(window,{key:'5'})
    expect(screen.getByText('0 / 3 сигналов')).toBeTruthy()
    press(symbols[0])
    expect(screen.getByText('1 / 3 сигналов')).toBeTruthy()
  })

  it('allows skipping without any penalty or extra credit and stops a zero-score series cleanly',()=>{
    render(<NexSequence onBack={()=>{}}/>)
    begin()
    for(let i=0;i<5;i++){
      hide()
      fireEvent.click(screen.getByRole('button',{name:'Пропустить раунд'}))
      expect(screen.getByText(`0 / ${i+3}`)).toBeTruthy()
      if(i<4)advance()
    }
    finish()
    expect(screen.getByText('0 / 25')).toBeTruthy()
    expect(screen.getByText('0 XP · 0 алмазов')).toBeTruthy()
  })

  it('does not send requests, write profile state or apply a response timer',()=>{
    const write=vi.spyOn(Storage.prototype,'setItem')
    const network=vi.spyOn(globalThis,'fetch')
    vi.useFakeTimers()
    try {
      render(<NexSequence onBack={()=>{}}/>)
      begin();const seq=visible();hide()
      act(()=>vi.advanceTimersByTime(60*60*1000))
      expect(screen.getByText('0 / 3 сигналов')).toBeTruthy()
      seq.forEach(press)
      expect(screen.getByText('3 / 3')).toBeTruthy()
      expect(write).not.toHaveBeenCalled()
      expect(network).not.toHaveBeenCalled()
    } finally {vi.useRealTimers()}
  })

  it('processes batched inputs in order and cannot mutate a finished round',()=>{
    render(<NexSequence onBack={()=>{}}/>)
    begin();const seq=visible();hide()
    act(()=>{for(const key of seq)window.dispatchEvent(new KeyboardEvent('keydown',{key:String(key)}));window.dispatchEvent(new KeyboardEvent('keydown',{key:'1'}))})
    expect(screen.getByText('3 / 3')).toBeTruthy()
    expect(screen.queryByRole('button',{name:/Круг/})).toBeNull()
  })
})

it('shows symbols without visible positional numbers but preserves accessible sequence order and round',()=>{
 render(<NexSequence onBack={()=>{}}/>);begin()
 const list=screen.getByRole('list',{name:'Последовательность для запоминания'})
 expect(list.textContent).toBe('')
 expect(within(list).getAllByRole('listitem').map(li=>li.getAttribute('aria-label')?.split('.')[0])).toEqual(['1','2','3'])
 expect(screen.getByText('Раунд',{exact:false})).toBeTruthy()
 hide();const recalled=screen.getByRole('list',{name:'Твои сигналы'});expect(recalled.textContent).toBe('')
})
