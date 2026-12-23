import type { MachineAccess, MachineLevel } from './ProgramBuilder'

export const MACHINE_LEVELS: [MachineLevel,string][] = [['none','Нет'],['few','Мало'],['enough','Достаточно'],['many','Много']]
export const MACHINES = [
  ['leg_press','Жим ногами'], ['lat_pulldown','Верхний блок'], ['seated_row','Нижний блок сидя'],
  ['chest_press','Жим от груди'], ['shoulder_press','Жим на плечи'], ['leg_curl_seated','Сгибание ног сидя'],
  ['leg_curl_lying','Сгибание ног лёжа'], ['leg_curl_standing','Сгибание ног стоя'], ['machine_row','Рычажная тяга'],
  ['crossover','Кроссовер'], ['calf_raise','Голень сидя'], ['bicep_curl','Бицепс в тренажёре'], ['leverage_deadlift','Рычажная становая'],
] as const
export function machineAccessLabel(access?:MachineAccess) {
  if (!access || access.level==='none') return ''
  const level = MACHINE_LEVELS.find(([id])=>id===access.level)?.[1] ?? ''
  const types = MACHINES.filter(([id])=>access.types.includes(id)).map(([,label])=>label)
  return `${level} тренажёров · ${types.length ? types.join(', ') : 'типы не указаны'}`
}
