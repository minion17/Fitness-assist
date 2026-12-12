import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import RetailCatalog from './RetailCatalog'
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
