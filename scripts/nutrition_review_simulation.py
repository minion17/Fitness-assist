"""Deterministic, open-loop 12-week regression simulation, not clinical outcome modeling."""
from datetime import date, timedelta
from types import SimpleNamespace
from math import sin
import csv, json, sys
from pathlib import Path

from backend.api.energy import assess_review, estimate, formula_norm, proposal, suggestion
from backend.core.nutrition import maintenance

SCENARIOS = [
    # id, goal, sex, height, weight, activity, true TDEE multiplier, recording pattern, opt-in, acceptance
    ("loss_complete","weight_loss","male",182,80,"moderate",.95,"complete",True,True),
    ("gain_complete","muscle_gain","female",167,61,"moderate",1.08,"complete",True,True),
    ("maintenance_shift","maintenance","male",180,75,"light",1.12,"shift",True,True),
    ("loss_partial","weight_loss","female",168,76,"light",1.0,"partial",True,True),
    ("gain_partial","mass_gain","male",188,89,"high",1.0,"partial",True,True),
    ("maintenance_sparse","maintenance","female",165,61,"moderate",1.0,"sparse",True,True),
    ("loss_sparse_weights","fat_loss","male",178,83,"moderate",.95,"sparse_weights",True,True),
    ("gain_low_entries","muscle_gain","male",186,84,"high",1.0,"low_entries",True,True),
    ("loss_excess_rate","weight_loss","female",168,70,"high",1.0,"rapid",True,True),
    ("loss_no_consent","weight_loss","male",190,96,"moderate",1.10,"complete",False,False),
    ("gain_declines","muscle_gain","male",180,76,"light",.94,"complete",True,False),
    ("loss_low_bmi","weight_loss","female",174,51,"light",1.0,"complete",True,True),
]
def run():
    rows=[]
    start=date(2026,1,1)
    for name,goal,sex,h,w,activity,scale,pattern,opt_in,accept in SCENARIOS:
        profile=SimpleNamespace(goal=goal,sex=sex,height_cm=h,weight_kg=w,birth_year=1996,activity=activity,
                                kcal_override=None,target_weight_kg=None)
        old=SimpleNamespace(**vars(profile)); opt=SimpleNamespace(last_applied_at=None)
        formula=maintenance(sex,profile.birth_year,h,w,activity); real=formula*scale
        true_w=w; diary={}; measurements=[]
        base=formula_norm(profile)
        for i in range(84):
            d=start+timedelta(days=i)
            true_burn=real*(1.1 if pattern=="shift" and i>=42 else 1)
            intake=base + 125*sin(i*.7)
            if pattern=="rapid": intake=true_burn-1200
            true_w += (intake-true_burn)/7700
            recorded=intake*(.65 if pattern=="partial" else .4 if pattern=="low_entries" else 1)
            present=pattern!="sparse" or i%3==0
            confirmed=present and pattern not in ("partial","sparse") and (i%11!=0)
            if present:diary[d]={"kcal":round(recorded,1),"complete":confirmed}
            if i%(20 if pattern=="sparse_weights" else 4)==0:
                measurements.append((d,round(true_w+.20*sin(i),2)))
            if (i+1)%7:continue
            today=d+timedelta(days=1); since=today-timedelta(days=27)
            data={day:v for day,v in diary.items() if since<=day<today}
            weights=[(day,kg) for day,kg in measurements if since<=day<today]
            est=estimate([v["kcal"] for v in data.values() if v["kcal"]>=800],[( (day-since).days,kg) for day,kg in weights])
            old_before=old.kcal_override or base; old_after=old_before
            if est:
                target=suggestion(est["tdee"],goal,sex,w)
                candidate=round(max(old_before-200,min(old_before+200,target))/10)*10
                if abs(candidate-old_before)>=50:old_after=candidate;old.kcal_override=candidate
            new_est,_,n_days,quality,note=assess_review(today,data,weights,profile)
            before=profile.kcal_override or base; after=before
            proposed=proposal(profile,new_est,quality,opt,today) if opt_in else None
            if proposed is not None and accept:
                after=proposed; profile.kcal_override=proposed; opt.last_applied_at=today
            rows.append(dict(scenario=name,week=(i+1)//7,goal=goal,pattern=pattern,opt_in=opt_in,accept=accept,
                verified_days=n_days,weight_samples=len(weights),quality=quality,legacy_before=old_before,legacy_after=old_after,
                offer=proposed,corrected_before=before,corrected_after=after,real_burn=round(true_burn),legacy_est=est["tdee"] if est else None,
                new_est=new_est["tdee"] if new_est else None))
    return rows

if __name__=="__main__":
    rows=run()
    assert len(rows)==144
    assert all(r["corrected_after"]==r["corrected_before"] for r in rows if not r["accept"] or not r["opt_in"] or r["quality"]!="usable_for_review")
    assert all(abs(r["corrected_after"]-r["corrected_before"])<=200 for r in rows)
    assert all(r["offer"] is None for r in rows if r["quality"]!="usable_for_review" or not r["opt_in"])
    assert any(r["offer"] for r in rows)
    out=Path(sys.argv[1] if len(sys.argv)>1 else "nutrition-review-simulation.csv")
    with out.open("w",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=list(rows[0])); writer.writeheader(); writer.writerows(rows)
    summary={s:dict(legacy_writes=sum(r["legacy_before"]!=r["legacy_after"] for r in rows if r["scenario"]==s),
        qualified=sum(r["quality"]=="usable_for_review" for r in rows if r["scenario"]==s),
        proposed=sum(r["offer"] is not None for r in rows if r["scenario"]==s),
        accepted=sum(r["corrected_before"]!=r["corrected_after"] for r in rows if r["scenario"]==s)) for s,*_ in SCENARIOS}
    print(json.dumps(summary,indent=2))
