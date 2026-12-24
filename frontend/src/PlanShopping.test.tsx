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
    expect(text.split('\n')).toHaveLength(2)
    expect(text).toContain('Яйца — 2 шт (≈ 56 г нужно); фасовка по смете: 1 уп. × 550 г')
    expect(text).toContain('Рис — 1,149 кг; фасовка по смете: 3 уп. × 450 г')
  }finally{
    if(previous)Object.defineProperty(navigator,'clipboard',previous)
    else Reflect.deleteProperty(navigator,'clipboard')
  }
})
