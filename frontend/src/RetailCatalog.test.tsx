import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import RetailCatalog, { RetailInfo } from './RetailCatalog'
afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it('shows store sources and distinguishes absent fiber from zero sugar', async () => {
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>[{id:1,name:'Молоко Тест',brand:'Тест',retail_key:'r',kcal:60,protein_g:3,fat_g:3.2,carbs_g:4.7,sugar_g:0,salt_g:null,fiber_g:null,stores:['Магнит','Пятёрочка'],sources:[{store:'Магнит',url:'https://magnit.ru/product/1',observed_date:'2026-12-02'}]}]}))
 render(<RetailCatalog onClose={()=>{}} />)
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'молоко'}})
 await waitFor(()=>expect(screen.getByText('Молоко Тест')).toBeTruthy())
 expect(screen.getByText('Магнит, Пятёрочка')).toBeTruthy()
 fireEvent.click(screen.getByText('Молоко Тест'))
 expect(screen.getByText(/Сахар: 0 г/)).toBeTruthy();expect(screen.getByText(/Клетчатка: нет данных/)).toBeTruthy()
 expect(screen.getByRole('link',{name:/Магнит/}).getAttribute('href')).toBe('https://magnit.ru/product/1')
})
it('reports failure instead of showing a successful empty catalog', async()=>{
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')))
 render(<RetailCatalog onClose={()=>{}} />);fireEvent.change(screen.getByRole('searchbox'),{target:{value:'молоко'}})
 await waitFor(()=>expect(screen.getByRole('alert').textContent).toContain('Поиск недоступен'))
})

it('shows storage and readiness separately without calling a frozen meal raw', () => {
 render(<RetailInfo product={{id:1,name:'Рис с овощами',brand:null,category:null,retail_key:'r',kcal:120,protein_g:3,fat_g:2,carbs_g:20,storage_state:'frozen',preparation_state:'ready'}} />)
 expect(screen.getByText('Хранение: замороженный продукт')).toBeTruthy()
 expect(screen.getByText('Готовность: готовый продукт')).toBeTruthy()
})
it('shows a conflict without guessing a storage state', () => {
 render(<RetailInfo product={{id:1,name:'Рыба',brand:null,category:null,retail_key:'r',kcal:120,protein_g:20,fat_g:4,carbs_g:0,state_conflict:true}} />)
 expect(screen.getByText(/Состояние в источниках различается/)).toBeTruthy()
 expect(screen.queryByText(/Хранение:/)).toBeNull()
})
