import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import HealthPreview from './HealthPreview'

beforeEach(() => sessionStorage.clear())
afterEach(cleanup)
const back = () => {}
function consent() {
  expect((screen.getByRole('button', { name: 'Открыть демо' }) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'Открыть демо' }))
}
function lab(value: string, date: string, unit = 'ед.') {
  fireEvent.click(screen.getByRole('button', { name: 'Добавить анализ' }))
  fireEvent.change(screen.getByLabelText('Название показателя'), { target: { value: 'Показатель A' } })
  fireEvent.change(screen.getByLabelText('Дата анализа'), { target: { value: date } })
  fireEvent.change(screen.getByLabelText('Результат'), { target: { value } })
  fireEvent.change(screen.getByLabelText('Единица измерения'), { target: { value: unit } })
  fireEvent.change(screen.getByLabelText(/Референс из бланка/), { target: { value: 'выдумано' } })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
}

describe('local health preview', () => {
  it('refuses non-dev account without touching stored consent', () => {
    render(<HealthPreview devId={1} onBack={back}/>)
    expect(screen.getByText(/доступно только в локальном/)).toBeTruthy()
    expect(sessionStorage.length).toBe(0)
  })
  it('collects only explicit mock consent, separates units and persists per session account', () => {
    const v = render(<HealthPreview devId={-961} onBack={back}/>)
    expect(screen.queryByRole('button', { name: 'Добавить анализ' })).toBeNull()
    consent()
    lab('2,5', '2020-03-01')
    lab('-1', '2020-03-02')
    lab('100', '2020-03-03', 'другая ед.')
    expect(screen.getByRole('img', { name: 'График: Показатель A, ед., 2 записей' })).toBeTruthy()
    expect(screen.getAllByText('Референс из бланка: выдумано')).toHaveLength(3)
    v.unmount()
    render(<HealthPreview devId={-961} onBack={back}/>)
    expect(screen.getAllByText('Референс из бланка: выдумано')).toHaveLength(3)
    cleanup()
    render(<HealthPreview devId={-962} onBack={back}/>)
    expect(screen.getByRole('button', { name: 'Открыть демо' })).toBeTruthy()
    expect(screen.queryByText('Показатель A')).toBeNull()
  })
  it('records supplement, confirms deletion and revokes all test data', () => {
    render(<HealthPreview devId={-961} onBack={back}/>)
    consent()
    lab('5', '2020-03-01')
    fireEvent.click(screen.getByRole('button', { name: 'БАДы' }))
    fireEvent.click(screen.getByRole('button', { name: 'Записать приём' }))
    fireEvent.change(screen.getByLabelText('Название БАД'), { target: { value: 'Добавка A' } })
    fireEvent.change(screen.getByLabelText('Количество / дозировка'), { target: { value: 'Тестовая порция' } })
    fireEvent.change(screen.getByLabelText('Дата', { exact: true }), { target: { value: '2020-03-01' } })
    fireEvent.change(screen.getByLabelText('Время'), { target: { value: '10:30' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(screen.getByText('Тестовая порция')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Удалить запись Добавка A' }))
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }))
    expect(screen.getByText('Тестовая порция')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Отозвать тестовое согласие' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Данные и конфиденциальность' }))
    fireEvent.click(screen.getByRole('button', { name: 'Отозвать тестовое согласие' }))
    fireEvent.click(screen.getByRole('alertdialog').querySelector('button.health-delete')!)
    expect(screen.getByRole('button', { name: 'Открыть демо' })).toBeTruthy()
    expect(sessionStorage.getItem('nextly-health-preview-v1:-961')).toBeNull()
  })
})
