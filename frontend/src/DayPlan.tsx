// Home: «План дня» — what the ring's percent is made of. One row per part with its own bar and one concrete next step;
// opened from the mascot's «До 100%» line, so the home screen itself stays quiet.
import { Bar, Sheet } from './ui'

export type PlanPart = { label: string; pct: number | null; text: string; hint: string; over?: boolean } // pct null: not in today's ring

export function DayPlan({ total, parts, onClose }: { total: number; parts: PlanPart[]; onClose: () => void }) {
  return (
    <Sheet title="План дня" onClose={onClose}>
      <p className="sub">Сегодня выполнено {total}%. Процент это среднее по частям ниже.</p>
      <ul className="plan-list">
        {parts.map((p) => (
          <li key={p.label} className="plan-row">
            <div className="plan-head"><b>{p.label}</b><span className={p.over ? 'warn' : 'sub'}>{p.text}</span></div>
            {p.pct !== null && <Bar value={p.pct} goal={100} warnOver={false} color={p.over ? 'var(--warn)' : undefined} />}
            <p className="sub">{p.hint}</p>
          </li>
        ))}
      </ul>
      <p className="sub">Калории засчитываются полностью в коридоре 90–110% нормы. Тренировка добавляется в расчёт в тот день, когда ты её сделал, дни отдыха процент не снижают.</p>
    </Sheet>
  )
}
