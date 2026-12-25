export type WorkoutRecord = {kind:string;value?:number;previous?:number;reps?:number;added_weight_kg?:number;bodyweight_kg?:number}

export function recordLabel(name:string,record:WorkoutRecord):string {
  if(record.kind==='total_load' && record.value!=null && record.reps!=null) {
    return `${name} · ${record.value.toLocaleString('ru-RU',{maximumFractionDigits:1})} кг суммарно × ${record.reps}`
  }
  return name
}
