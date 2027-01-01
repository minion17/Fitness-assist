import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import PlanShopping from './PlanShopping'

vi.mock('./telegram',()=>({api:vi.fn(),postJson:vi.fn()}))
vi.mock('./haptics',()=>({haptic:vi.fn()}))
afterEach(()=>{cleanup();vi.restoreAllMocks()})

it('показывает вес без округления вниз, штуки с округлением вверх и фасовку для полной сметы',async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined)
  const previous=Object.getOwnPropertyDescriptor(navigator,'clipboard')
  Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true})
  try{
    render(<PlanShopping items={[
      {productId:'egg',product:'Яйца',grams:56,packs:1,packGrams:550,costRub:100},
      {productId:'rice',product:'Рис',grams:1149,packs:3,packGrams:450,costRub:510},
    ]}/>)
    screen.getByText('Список продуктов').closest('details')!.open=true
    expect(screen.getByText('2 шт',{exact:false})).toBeTruthy()
    expect(screen.getByText('56 г нужно · 1 уп. × 550 г')).toBeTruthy()
    expect(screen.getByText('1,149 кг',{exact:false})).toBeTruthy()
    expect(screen.getByText('3 уп. × 450 г')).toBeTruthy()
    fireEvent.click(screen.getByRole('button',{name:'Скопировать весь список'}))
    await waitFor(()=>expect(writeText).toHaveBeenCalledOnce())
    const text=writeText.mock.calls[0][0] as string
    expect(text.split('\n')).toContain('Крупы и гарниры')
    expect(text.split('\n')).toContain('Яйца')
    expect(text).toContain('Яйца — 2 шт (≈ 56 г нужно); фасовка по смете: 1 уп. × 550 г')
    expect(text).toContain('Рис — 1,149 кг; фасовка по смете: 3 уп. × 450 г')
  }finally{
    if(previous)Object.defineProperty(navigator,'clipboard',previous)
    else Reflect.deleteProperty(navigator,'clipboard')
  }
})

it('копирует список по отделам, исключает то, что есть дома, и сохраняет смысл веса консервов',async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined)
  const previous=Object.getOwnPropertyDescriptor(navigator,'clipboard')
  Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true})
  const onHome=vi.fn()
  try{
    render(<PlanShopping days={7} home={new Set(['rice'])} onHome={onHome} items={[
      {productId:'rice',product:'Рис',grams:1149,packs:3,packGrams:450,costRub:510},
      {productId:'chickpeas',product:'Нут консервированный',grams:422,packs:2,packGrams:240,packNetGrams:400,weightBasis:'drained',costRub:300},
      {productId:'beans',product:'Фасоль красная консервированная',grams:726,packs:4,packGrams:240,packNetGrams:400,weightBasis:'drained',costRub:500},
      {productId:'egg',product:'Яйца',grams:56,packs:1,packGrams:550,costRub:100},
    ]}/>)
    screen.getByText('Список продуктов').closest('details')!.open=true
    const row=screen.getByRole('checkbox',{name:'Нут консервированный: есть дома'}).closest('li')!
    expect(row.querySelector('.basket-item-name')?.textContent).toBe('Нут консервированный')
    expect(row.querySelector('.basket-item-amount .basket-pack-qty')?.textContent).toContain('без заливки')
    fireEvent.click(screen.getByRole('checkbox',{name:'Нут консервированный: есть дома'}))
    expect(onHome).toHaveBeenCalledWith('chickpeas')
    fireEvent.click(screen.getByRole('button',{name:'Скопировать весь список'}))
    await waitFor(()=>expect(writeText).toHaveBeenCalledOnce())
    const lines=(writeText.mock.calls[0][0] as string).split('\n')
    expect(lines[0]).toBe('Покупки на 7 дней')
    expect(lines).toContain('Бобовые')
    expect(lines).toContain('Яйца')
    expect(lines.some(l=>l.startsWith('Фасоль красная консервированная — 726 г;'))).toBe(true)
    expect(lines.some(l=>l.startsWith('Рис —'))).toBe(false)
    expect(lines.some(l=>l.startsWith('Нут консервированный — 422 г;')&&l.includes('240 г без заливки'))).toBe(true)
  }finally{
    if(previous)Object.defineProperty(navigator,'clipboard',previous)
    else Reflect.deleteProperty(navigator,'clipboard')
  }
})

it('при запрете буфера обмена предлагает выделяемый текст без отправки данных',async()=>{
  const writeText=vi.fn().mockRejectedValue(new Error('permission'))
  const previous=Object.getOwnPropertyDescriptor(navigator,'clipboard')
  Object.defineProperty(navigator,'clipboard',{value:{writeText},configurable:true})
  try{
    render(<PlanShopping items={[{productId:'rice',product:'Рис',grams:1149,packs:3,packGrams:450,costRub:100}]}/>)
    screen.getByText('Список продуктов').closest('details')!.open=true
    fireEvent.click(screen.getByRole('button',{name:'Скопировать весь список'}))
    const field=await screen.findByRole('textbox',{name:'Текст списка покупок'})
    expect((field as HTMLTextAreaElement).readOnly).toBe(true)
    expect((field as HTMLTextAreaElement).value).toContain('Рис — 1,149 кг')
  }finally{
    if(previous)Object.defineProperty(navigator,'clipboard',previous)
    else Reflect.deleteProperty(navigator,'clipboard')
  }
})
