"""Auditable paired longitudinal replay. Synthetic journals only; no efficacy estimates.

Run from repo root: python docs/training-night/simulate.py --out /tmp/replay
Baseline is loaded from exact verified integration commit.
Both policies receive identical generated prescriptions and observations, not
simulated muscle growth. The API integration is tested separately.
"""
from __future__ import annotations
import argparse, csv, json, re, subprocess, sys, types
import os
os.environ.setdefault("DATABASE_URL","postgresql+asyncpg://unused@127.0.0.1/unused")
from collections import Counter,defaultdict
from statistics import median
from datetime import datetime,timedelta,timezone
from pathlib import Path
from itertools import product
ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT),str(ROOT/'tests')]
from test_training_intent import catalog,profile
from test_training_persona_matrix import CASES
from backend.api.main import compute_training_preview,TrainingPreviewIn,cardio_sensitive_lift
from fastapi import HTTPException
from backend.core.training_phases import phase_for,phase_plan,apply_phase,contiguous_prescription_history,phase_starter_weights
from backend.core.training_feedback import decide,comparison_gap,progression_hold
from backend.core.training_schedule import upcoming_dates,cycle_progress,assignment_view,defer_assignment
BASE='afda7c5ffb033d619bd844701fe1628149e0a5d0'
def module(name):
    source=subprocess.check_output(['git','show',f'{BASE}:backend/core/{name}.py'],cwd=ROOT,text=True)
    m=types.ModuleType('baseline_'+name);exec(compile(source,name,'exec'),m.__dict__);return m
old=module('training_feedback');old_phase=module('training_phases')
def baseline_prefix(events,n,reps):
    return [e for e in events if e['prescribed_count']==n and e['prescribed_reps']==reps]
def decision(variant,item,history,at,hard_events,phase,pattern,no_sleep,cardio,allow,gap):
    n,reps=item['sets'],item['reps']
    legacy=variant=='base'
    feedback=old.decide if legacy else decide
    hold=(old.progression_hold if legacy else progression_hold)(item['exercise_id'],at,
        [e for e in hard_events if e['other_day']] if legacy else hard_events,phase)
    if cardio and hold is None:hold='cardio_hold'
    sid=item['source_id']; body=bool(item.get('is_bodyweight')); band=sid=='Band_Assisted_Pull-Up'
    if history and (history[0]['prescribed_count'],history[0]['prescribed_reps'])!=(n,reps):
        prior=history[0]
        allow_carry=not band and hold not in {'recent_hard_hold','weekly_recovery_hold'}
        if not legacy and n>prior['prescribed_count'] and (no_sleep or cardio):
            allow_carry=False
        weights=(old_phase.phase_starter_weights if legacy else phase_starter_weights)(prior,n,reps,at,gap,body) if allow_carry else None
        m=re.fullmatch(r'\s*(\d+)(?:\s*[-–—]\s*(\d+))?\s*',reps)
        target=({'weight_kg':weights[0]} if len(set(weights))==1 else {'weights_kg':weights})|{'reps':[int(m[1])]*n} if weights and m else None
        return {'code':'phase_transition','next_target':target}
    events=(baseline_prefix if legacy else contiguous_prescription_history)(history,n,reps)
    return feedback(reps,n,events,at,load_step_kg=item.get('load_step_kg'),
        requires_external_load=not body and not band,bodyweight_progression=sid in {'Pullups','Parallel_Bar_Dip','Pushups','Incline_Push-Up','NEXTLY_Wall_Pushup'},
        weighted_bodyweight_comparable=sid in {'Pullups','Parallel_Bar_Dip'},band_assisted=band,
        skill_stage={'NEXTLY_Wall_Pushup':'wall','Incline_Push-Up':'incline'}.get(sid),allow_increase=allow,max_gap_days=gap,
        suppress_increase=no_sleep,hold_reason=hold) or {'code':'unsupported','next_target':None}
def target_weights(result,n):
    t=result['next_target']
    if not t:return []
    return t.get('weights_kg') or [t.get('weight_kg')]*n
def simulate(case,weeks,pattern,rows,cases):
    start=datetime(2026,9,7,12,tzinfo=timezone.utc)
    schedule=dict(case['schedule'])
    if schedule['kind'] in {'2_2','7_7','flexible'}:schedule['anchor']=start.date().isoformat()
    count=len(schedule.get('weekdays',[])) or schedule.get('sessions',2)
    p=profile(case['experience'],count,case['minutes'])
    kw=dict(goal=case['goal'],priority=case['priority'],equipment=set(case['equipment']),cycle_weeks=weeks,
            schedule=schedule,session_minutes=case['minutes'],benchmarks=case['benchmarks'],barbell_step_kg=2.5,
            equipment_steps={})
    gear=set(case['equipment'])
    if 'Штанга' not in gear:kw['barbell_step_kg']=None
    for names,key,step in [({'Гантель','Гантели'},'dumbbell',1),({'Гиря','Гири'},'kettlebell',2),({'Тренажёр','Блок'},'machine',2.5),({'Турник','Брусья'},'added_weight',1.25)]:
        if gear & names:kw['equipment_steps'][key]=step
    if 'Тренажёр' in case['equipment']:kw['machine_access']={'level':'few','types':['leg_press','lat_pulldown']}
    if case['target']:kw.update(target_weight_kg=case['target'][0],target_reps=case['target'][1])
    if pattern=='sport':kw['athlete_load']={'hard_sessions':{'running':2},'recent_working_sets':18,'recent_strength_days':2}
    try:plan=compute_training_preview(p,CATALOG,TrainingPreviewIn(**kw))
    except TypeError: # keep parameters exact; fail rather than silently substitute if schema changed
        raise
    except HTTPException as e:
        cases.append({'profile':case['label'],'weeks':weeks,'pattern':pattern,'blocked':str(e.detail)});return
    days=plan['days'];ids=list(range(len(days)))
    phases=plan['phase_plan']
    schedule=plan['schedule'];gap=comparison_gap(schedule)
    allow=not (case['goal']=='maintain' and case['priority']=='none')
    state={'since':start.date().isoformat(),'events':[]};logs=[];hs={};all_hard=[]
    completed=skips=partial=0
    for k,day in enumerate(upcoming_dates(schedule,start.date(),weeks*4+10)):
        at=datetime.combine(day,start.timetz())
        if at>=start+timedelta(weeks=weeks):break
        progress,last=cycle_progress(ids,weeks,logs,at.tzinfo)
        di=progress['next_day_id']
        if di is None:break
        round_no=progress['completed_by_day'][di]+1
        if pattern=='gaps' and k in {2,3,8,9,10}:
            view=assignment_view(schedule,state,progress,day,last)
            due=datetime.fromisoformat(view['due_date']).date()
            state=defer_assignment(schedule,state,progress,day,last,'skipped' if k%2 else 'rescheduled',f'{k}',due,di,round_no)
            after,_=cycle_progress(ids,weeks,logs,at.tzinfo)
            assert progress==after
            skips+=1;continue
        phase=phase_for(phases,round_no); items=apply_phase(days[di]['exercises'],phase)
        partial_now=pattern=='gaps' and k in {6,14}
        for item in items:
            if item.get('unit','reps')!='reps' or item.get('superset'):continue
            ex=BY_ID[item['exercise_id']]
            if (item['source_id']!='Band_Assisted_Pull-Up' and (set(ex.equipment or [])&{'Резина','Эспандер'} or 'assist' in (item['source_id'] or '').lower())) or sum(x['exercise_id']==item['exercise_id'] for x in items)!=1:
                continue
            item={**item,'is_bodyweight':getattr(BY_ID[item['exercise_id']],'is_bodyweight',False)}
            n,reps=item['sets'],item['reps']; bounds=[int(x) for x in re.findall(r'\d+',reps)]
            if not bounds:continue
            lo,hi=bounds[0],bounds[-1];key=(di,item['exercise_id'])
            history=hs.setdefault(key,[]);hard=[dict(e,other_day=e['day']!=di) for e in all_hard]
            sleep=pattern=='sleep_cardio' and k%3==2
            cardio=pattern=='sleep_cardio' and k%3==1 and cardio_sensitive_lift(item['source_id'])
            a=decision('base',item,history[:6],at,hard,phase,pattern,sleep,cardio,allow,gap)
            b=decision('candidate',item,history[:6],at,hard,phase,pattern,sleep,cardio,allow,gap)
            old_w=target_weights(a,n);new_w=target_weights(b,n)
            measured=[s['weight'] for s in history[0]['sets']] if history else []
            def raised(w):
                return bool(w and measured and any(x is not None and isinstance(x,(int,float)) and x>measured[min(i,len(measured)-1)] for i,x in enumerate(w)))
            def delta(w):
                if not w or len(w)!=len(measured) or not all(isinstance(x,(int,float)) and x is not None for x in w+measured):return None
                return median([x-y for x,y in zip(w,measured)])
            rows.append({'profile':case['label'],'weeks':weeks,'pattern':pattern,'date':day.isoformat(),'round':round_no,'day':di,
                 'experience':case['experience'],'goal':case['goal'],'schedule':schedule['kind'],'exercise':item['source_id'],'phase':phase['kind'],'sets':n,'sleep':sleep,'cardio':cardio,
                 'baseline_code':a['code'],'candidate_code':b['code'],'baseline_raise':raised(old_w),'candidate_raise':raised(new_w),
                 'last_observed_weights':json.dumps(measured),'baseline_delta_kg':delta(old_w),'candidate_delta_kg':delta(new_w),'baseline_target':json.dumps(a['next_target'],ensure_ascii=False),'candidate_target':json.dumps(b['next_target'],ensure_ascii=False)})
            # Fixed synthetic observations, independent of either policy.
            starter=item.get('planned_weights') or []
            body=item.get('is_bodyweight');kg=(starter[0] if starter and starter[0] is not None else 0 if body else 40)
            rating='easy'
            if pattern=='fatigue' and k%6 in {3,4}:rating='hard'
            if pattern=='unknown' and k%3 in {1,2}:rating=None
            if pattern=='regress' and k%5 in {2,3}:kg=max(0,kg-5);hi=lo-1 if lo>1 else 1;rating='hard'
            if pattern=='phase_boundary' and phase['kind']=='review':rating='hard';kg=max(0,kg-5)
            sets=[dict(number=i,reps=hi,duration=None,weight=kg,effort=rating,
                       assistance='green foot' if item['source_id']=='Band_Assisted_Pull-Up' else '50 см' if item['source_id'] in {'NEXTLY_Wall_Pushup','Incline_Push-Up'} else None)
                       for i in range(1,n+1-int(partial_now))]
            history.insert(0,dict(at=at,prescribed_count=n,prescribed_reps=reps,sets=sets,bodyweight_kg=case['weight_kg']))
            if rating=='hard':all_hard.append(dict(at=at,exercise_id=item['exercise_id'],effort='hard',day=di))
        logs.append((di,at,'partial' if partial_now else 'complete',round_no))
        if partial_now:partial+=1
        else:completed+=1
    progress,_=cycle_progress(ids,weeks,logs,start.tzinfo)
    cases.append({'profile':case['label'],'weeks':weeks,'pattern':pattern,'calendar_workouts':completed+partial,'completed':completed,'partial':partial,'skips':skips,
        'rounds_completed':progress['completed_rounds'],'plan_minutes':max(d['estimated_minutes'] for d in days),'limit_minutes':case['minutes'],
        'plan_slots':sum(e['sets'] for d in days for e in d['exercises']),'blocked':None})
    assert max(d['estimated_minutes'] for d in days)<=case['minutes']
CATALOG=catalog()
BY_ID={x.id:x for x in CATALOG}
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path,required=True);arg=parser.parse_args();arg.out.mkdir(parents=True,exist_ok=True)
    rows=[];cases=[]
    for case,weeks,pattern in product(CASES,[8,12],['stable','fatigue','regress','sleep_cardio','gaps','unknown','phase_boundary','sport']):
        simulate(case,weeks,pattern,rows,cases)
    for name,records in [('events',rows),('scenarios',cases)]:
        with (arg.out/(name+'.csv')).open('w') as f:
            fields=list(dict.fromkeys(k for r in records for k in r));w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(records)
    assert rows and any(not c['blocked'] for c in cases), 'No feasible simulated cases'
    summary={'baseline':BASE,'scenarios':len(cases),'blocked':sum(bool(x['blocked']) for x in cases),'exercise_observations':len(rows),
        'baseline_raises':sum(r['baseline_raise'] for r in rows),'candidate_raises':sum(r['candidate_raise'] for r in rows),
        'changed_recommendations':sum(r['baseline_target']!=r['candidate_target'] or r['baseline_code']!=r['candidate_code'] for r in rows),
        'baseline_codes':dict(Counter(r['baseline_code'] for r in rows)),'candidate_codes':dict(Counter(r['candidate_code'] for r in rows)),
        'changes':dict(Counter(r['baseline_code']+' → '+r['candidate_code'] for r in rows if r['baseline_target']!=r['candidate_target'] or r['baseline_code']!=r['candidate_code']))}
    groups=defaultdict(list)
    for r in rows:
        for key in ('profile','experience','goal','schedule','pattern'):
            groups[(key,r[key])].append(r)
    by_group=[]
    for (key,group),rs in sorted(groups.items()):
        record={'dimension':key,'group':group,'observations':len(rs)}
        for version in ('baseline','candidate'):
            ds=[r[version+'_delta_kg'] for r in rs if r[version+'_delta_kg'] is not None]
            raises=sum(r[version+'_raise'] for r in rs)
            record.update({version+'_raise_count':raises,version+'_raise_rate':round(raises/len(rs),5),
                           version+'_median_matched_delta_kg':median(ds) if ds else None,
                           version+'_median_positive_delta_kg':median([d for d in ds if d>0]) if any(d>0 for d in ds) else None,
                           version+'_comparable_target_rows':len(ds)})
        by_group.append(record)
    with (arg.out/'group_metrics.csv').open('w') as f:
        w=csv.DictWriter(f,fieldnames=list(by_group[0]));w.writeheader();w.writerows(by_group)
    summary['workouts']=sum(c.get('calendar_workouts',0) for c in cases)
    summary['partial']=sum(c.get('partial',0) for c in cases)
    summary['skips']=sum(c.get('skips',0) for c in cases)
    (arg.out/'summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps(summary,ensure_ascii=False,indent=2))
