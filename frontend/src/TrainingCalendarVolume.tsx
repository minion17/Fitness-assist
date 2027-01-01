import {formatTrainingDate} from './types'
import {plainPhaseLabel} from './TrainingPlanVisual'
export const ROLE_LABELS:Record<string,string> = {knee:"Колено / ноги",hip:"Разгибание бедра",press:"Горизонтальный жим",row:"Горизонтальная тяга",vertical_pull:"Вертикальная тяга",vertical_press:"Жим вверх",hamstrings:"Сгибание колена",core:"Корпус",biceps:"Бицепс",triceps:"Трицепс",calves:"Голень",glutes:"Ягодицы"}
const MUSCLE_LABELS:Record<string,string>={chest:'Грудь',triceps:'Трицепс',biceps:'Бицепс',shoulders:'Плечи',quadriceps:'Квадрицепс',hamstrings:'Задняя поверхность бедра',glutes:'Ягодицы',calves:'Голени',lats:'Широчайшие','middle back':'Средняя часть спины','lower back':'Разгибатели спины',traps:'Трапеции',abdominals:'Корпус',forearms:'Предплечья',adductors:'Приводящие',abductors:'Отводящие',neck:'Шея'}
export type CalendarDose = {from:string;to:string;sessions:number;sets_by_role:Record<string,number>;total_working_sets?:number;primary_sets?:Record<string,number>;secondary_sets?:Record<string,number>;unclassified_sets?:number;phase_labels?:string[]}
function DoseList({values,labels}:{values:Record<string,number>;labels:Record<string,string>}) {
  return <ul>{Object.entries(values).map(([key,sets])=><li key={key}>{labels[key]??key}: {sets}</li>)}</ul>
}
export function BlockCalendar({weeks,remaining=false}:{weeks:CalendarDose[];remaining?:boolean}) {
  return <details className="intent-plan-explanation"><summary>{remaining?'Нагрузка оставшихся недель':'Нагрузка по неделям'}</summary>
    <p className="sub">{remaining?'Прогноз оставшихся назначений по актуальному графику. Выполненные тренировки не повторяются.':'Прогноз всего блока при выполнении по графику.'} Основные и вспомогательные мышцы отмечены по каталогу; эти подходы не суммируются в норму на мышцу.</p>
    {weeks.map(w=><details className="intent-session" key={w.from}>
      <summary>{formatTrainingDate(w.from)} – {formatTrainingDate(w.to)} · {w.sessions ? `${w.sessions} зан. · ${w.total_working_sets??Object.values(w.sets_by_role).reduce((a,b)=>a+b,0)} подх.` : 'Отдых'}</summary>
      {w.sessions ? <div>
        {!!w.phase_labels?.length&&<p className="sub">{w.phase_labels.map(plainPhaseLabel).join(' · ')}</p>}
        <DoseList values={w.sets_by_role} labels={ROLE_LABELS}/>
        {!!Object.keys(w.primary_sets??{}).length&&<><b>Основные мышцы</b><DoseList values={w.primary_sets!} labels={MUSCLE_LABELS}/></>}
        {!!Object.keys(w.secondary_sets??{}).length&&<><b>Вспомогательные мышцы</b><DoseList values={w.secondary_sets!} labels={MUSCLE_LABELS}/></>}
        {!!w.unclassified_sets&&<p className="sub">Без подтверждённой мышечной разметки: {w.unclassified_sets} подх.</p>}
      </div>:<p className="sub">По выбранному графику занятий нет.</p>}
    </details>)}
  </details>
}
