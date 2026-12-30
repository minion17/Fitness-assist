from datetime import date
from itertools import product

from backend.core.nutrition import ACTIVITY, MIN_CALORIES, WEEKLY_RATE, cycle, daily_targets


def test_cycle_never_uses_calories_below_the_profile_floor():
    # Calorie floor is constrained at base-target calculation but must be honored on rest days too.
    t = daily_targets('female', date.today().year-60, 150, 42, 'low', 'weight_loss')
    assert t['calories'] == 1200
    week = [cycle(t,150,42,[0,2,4],d,False) for d in range(7)]
    assert min(x['calories'] for x in week) >= 1200


def test_adult_profile_targets_and_weekly_carbohydrate_cycle_matrix():
    # 7,000 synthetic profiles across sexes, goals, heights, weights, activity and age.
    count = 0
    for sex,h,w,age,a,g in product(MIN_CALORIES,[120,150,180,200,230],[30,45,60,90,120,180,300],[20,45,70,100],ACTIVITY,WEEKLY_RATE):
        base=daily_targets(sex,date.today().year-age,h,w,a,g)
        assert base['calories'] >= MIN_CALORIES[sex]
        assert all(base[k]>=0 for k in ('protein','fat','carbs'))
        for n in (1,3,6,7):
            week=[cycle(base,h,w,list(range(n)),d,False,minimum_calories=MIN_CALORIES[sex]) for d in range(7)]
            assert all(day['calories'] >= MIN_CALORIES[sex] for day in week)
            assert all(day['protein']==base['protein'] and day['fat']==base['fat'] and day['carbs']>=0 for day in week)
            assert abs(sum(day['calories'] for day in week)-7*base['calories'])<=28
        count+=1
    assert count==7000


def test_versioned_snapshot_independently_recomputes_catalog_nutrients_and_shopping():
    import copy
    import json
    from pathlib import Path
    from fastapi import HTTPException
    import pytest
    from backend.api.saved_meal_plan import SavedPlanIn, validate_snapshot

    core=json.loads((Path(__file__).parents[1]/'content/recipes/meal_catalog_core.json').read_text())
    item=core['nutrients']['edamame']
    macros={k:int(item[k]+.5) for k in ('kcal','protein_g','fat_g','carbs_g')}
    meal={'id':'edamame','name':'Эдамаме с солью','meal':'snack','minutes':8,
          'instructions':'1. Опусти замороженные бобы эдамаме в кипящую подсоленную воду. 2. Вари 4–5 минут и откинь на дуршлаг. 3. Посоли крупной солью и ешь, выдавливая бобы из стручков.',
          'tags':['edamame','soy','legumes'],'ingredients':[{'productId':'edamame','product':'Эдамаме','grams':100}],
          'nutrition':macros,'portions':2,'costRub':96.67}
    # 100g/adult, two adults, 300g reference pack at 290 rubles.
    payload={'input':{'days':1,'calories':2000,'allergies':'','persons':2,'selectedMeals':['snack'],'sharedMeals':['snack']},
             'plan':{'days':[{'day':1,'meals':[meal],'totals':macros}],'catalogVersion':'2026-12-27-v1','costBasis':'whole-pack',
                     'shopping':[{'productId':'edamame','product':'Эдамаме','grams':200,'packs':1,'packGrams':300,'costRub':290}],
                     'quality':{'status':'best_effort','energyDays':1,'macroDays':1,'averageMacroMisses':2,'budget':'not_set'},
                     'warnings':[],'basketCostRub':290,'portionCostRub':193.34,'budgetRub':None}}
    assert validate_snapshot(SavedPlanIn(**payload))==payload
    for target,value in [('nutrition',1),('purchase_grams',10),('pack_cost',1),('basket',1),('portions',1),('day',2),('selected',['dinner']),('fractional',99.5),('duplicate',1),('sex',[]),('macro_kcal',999)]:
        bad=copy.deepcopy(payload)
        if target=='nutrition':
            bad['plan']['days'][0]['meals'][0]['nutrition']['protein_g']=value
            bad['plan']['days'][0]['totals']['protein_g']=value
        if target=='purchase_grams':bad['plan']['shopping'][0]['grams']=value
        if target=='pack_cost':bad['plan']['shopping'][0]['costRub']=value
        if target=='basket':bad['plan']['basketCostRub']=value
        if target=='portions':bad['plan']['days'][0]['meals'][0]['portions']=value
        if target=='day':bad['plan']['days'][0]['day']=value
        if target=='selected':bad['input']['selectedMeals']=value
        if target=='fractional':bad['plan']['days'][0]['meals'][0]['ingredients'][0]['grams']=value
        if target=='duplicate':bad['plan']['days'][0]['meals'][0]['ingredients'].append(copy.deepcopy(meal['ingredients'][0]))
        if target=='sex':bad['input']['targetSex']=value
        if target=='macro_kcal':bad['input']['macros']={'protein_g':120,'fat_g':60,'carbs_g':220,'kcal':value}
        with pytest.raises(HTTPException) as e:
            validate_snapshot(SavedPlanIn(**bad))
        assert e.value.status_code==422,target


def test_real_frontend_snapshots_pass_server_gate_and_tamper_cannot_replace_saved_plan(client,seeded):
    import copy
    import json
    from pathlib import Path
    from backend.api.saved_meal_plan import SavedPlanIn, validate_snapshot
    from conftest import grant_pro, new_user_headers

    cases=json.loads((Path(__file__).parent/'fixtures/meal_catalog_snapshots_v1.json').read_text())
    for case in cases:
        assert validate_snapshot(SavedPlanIn(**case))==case
        h=new_user_headers()
        grant_pro(client,h)
        assert client.post('/api/consent',headers=h,json={'health':True}).status_code==200
        assert client.put('/api/meal-plan',headers=h,json=case).status_code==200
        current=client.get('/api/meal-plan',headers=h).json()
        assert current['plan']==case['plan']
        for field in ('catalogVersion','basketCostRub'):
            broken=copy.deepcopy(case)
            broken['plan'][field]='unknown' if field=='catalogVersion' else case['plan']['basketCostRub']-1
            r=client.put('/api/meal-plan',headers=h,json=broken)
            assert r.status_code==422
            assert client.get('/api/meal-plan',headers=h).json()['plan']==case['plan']
        forged=copy.deepcopy(case)
        forged['plan']['quality']['status']='best_effort' if case['plan']['quality']['status']=='within_targets' else 'within_targets'
        assert client.put('/api/meal-plan',headers=h,json=forged).status_code==422
        no_version=copy.deepcopy(case)
        del no_version['plan']['catalogVersion']
        assert client.put('/api/meal-plan',headers=h,json=no_version).status_code==422
        # Historical unversioned data still has a schema reader, but is no
        # longer accepted by the new-write API.
        legacy=copy.deepcopy(no_version);legacy['plan'].pop('quality',None);legacy['input'].pop('targetMode',None)
        assert validate_snapshot(SavedPlanIn(**legacy))==legacy
        assert client.put('/api/meal-plan',headers=h,json=legacy).status_code==422
        no_quality=copy.deepcopy(case);no_quality['plan'].pop('quality')
        assert client.put('/api/meal-plan',headers=h,json=no_quality).status_code==422
        assert client.get('/api/meal-plan',headers=h).json()['plan']==case['plan']
        meal=case['plan']['days'][0]['meals'][0]
        assert client.put('/api/meal-plan/today/0',headers=h,json={'completed':True}).status_code==200
        today=client.get('/api/food-logs',headers=h).json()
        assert len(today['items'])==1
        logged=today['items'][0]
        assert abs(logged['kcal']-meal['nutrition']['kcal'])<.01


def test_versioned_api_profile_guard_does_not_issue_adult_plan_to_minor(client):
    import json
    from pathlib import Path
    from conftest import grant_pro, new_user_headers, PROFILE
    case=json.loads((Path(__file__).parent/'fixtures/meal_catalog_snapshots_v1.json').read_text())[0]
    h=new_user_headers();grant_pro(client,h)
    assert client.post('/api/consent',headers=h,json={'health':True}).status_code==200
    assert client.put('/api/profile',headers=h,json={**PROFILE,'birth_year':date.today().year-16}).status_code==200
    assert client.put('/api/meal-plan',headers=h,json=case).status_code==422
    assert client.get('/api/meal-plan',headers=h).json() is None


def test_legacy_repeat_keeps_owned_snapshot_but_new_unchecked_writes_fail(client):
    from copy import deepcopy
    from datetime import timedelta

    from backend.core import clock
    from conftest import grant_pro, new_user_headers, seed_legacy_meal_plan

    h=new_user_headers(); other=new_user_headers()
    for headers in (h,other):
        grant_pro(client,headers)
        assert client.post('/api/consent',headers=headers,json={'health':False}).status_code==200
    meal={'id':'old','name':'Старый обед','meal':'lunch','ingredients':[{'grams':200}],
          'nutrition':{'kcal':300,'protein_g':25,'fat_g':10,'carbs_g':30}}
    body={'input':{'allergies':''},'plan':{'days':[{'day':1,'meals':[meal]}],'shopping':[],'warnings':[]}}
    assert client.put('/api/meal-plan',headers=h,json=body).status_code==422
    seed_legacy_meal_plan(client,h,body)
    assert client.get('/api/meal-plan',headers=h).json()['plan']==body['plan']
    candidate=deepcopy(body);candidate['plan']['days'][0]['meals'][0]['nutrition']['protein_g']=24
    assert client.put('/api/meal-plan',headers=h,json=candidate).status_code==422
    assert client.put('/api/meal-plan',headers=other,json=body).status_code==422
    assert client.get('/api/meal-plan',headers=h).json()['plan']==body['plan']
    tomorrow=clock.today()+timedelta(days=1)
    assert client.put('/api/meal-plan',headers=h,json={**body,'start':tomorrow.isoformat()}).status_code==200
    saved=client.get('/api/meal-plan',headers=h).json()
    assert saved['plan']==body['plan'] and saved['next_start']==tomorrow.isoformat()
