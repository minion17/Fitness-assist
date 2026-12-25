from test_training_v2_variation import plan, signature
from test_training_intent import catalog, profile
from backend.core.training_intent import build_preview


def test_advanced_three_day_rotation_has_balanced_direct_accessory_coverage():
    p=plan('advanced','gain_muscle')
    roles=p['quality']['sets_per_rotation']
    assert all(roles.get(r,0)>0 for r in ('knee','hip','press','row','vertical_pull','vertical_press','calves','core','biceps','triceps'))


def test_intermediate_three_day_rotation_purposes_differ():
    p=plan('intermediate','gain_muscle')
    assert len({signature(d) for d in p['days']})==3
    common=set.intersection(*(set(e['source_id'] for e in d['exercises']) for d in p['days']))
    assert common  # familiar base is retained


def test_unavailable_focus_is_explicit_even_if_other_focus_role_exists():
    p=profile('advanced',3,45);p.focus=['arms'];p.pushups='gt20';p.pullups='gt10'
    result=build_preview(p,catalog(),goal='gain_muscle',priority='none',equipment=set())
    assert any(x['code']=='focus_limit' for x in result['quality']['limitations'])


def test_glute_focus_increases_hip_extension_sets_or_discloses_limit():
    baseline=plan('advanced','gain_muscle')
    p=plan('advanced','gain_muscle',('glutes',))
    def glute_sets(r):
        return sum(i['sets'] for d in r['days'] for i in d['exercises'] if i['source_id'] in {'Barbell_Glute_Bridge','Hip_Lift_with_Band','Butt_Lift_Bridge','Single_Leg_Glute_Bridge','Glute_Kickback'})
    assert glute_sets(p)>glute_sets(baseline) or any(x['code']=='focus_limit' for x in p['quality']['limitations'])

def test_focus_comparator_includes_same_reported_load(monkeypatch):
    from backend.core import training_quality
    focus_dose_limits=training_quality.focus_dose_limits
    p=profile('advanced',3,60);p.focus=['arms'];p.pushups='gt20';p.pullups='gt10'
    b=profile('advanced',3,60);b.pushups='gt20';b.pullups='gt10'
    gear={"Гантели","Гантель","Штанга","Стойки","Скамья","Блок","Тренажёр","Турник"}
    opts=dict(goal='gain_muscle',priority='none',equipment=gear,athlete_load={"recent_working_sets":12,"hard_sessions":{"combat":3}})
    rows=catalog()
    baseline=build_preview(b,rows,**opts)
    captured=[]
    def verify(actual,comparison,focus):
        captured.append(comparison["quality"]["sets_per_rotation"])
        return focus_dose_limits(actual,comparison,focus)
    monkeypatch.setattr(training_quality,"focus_dose_limits",verify)
    actual=build_preview(p,rows,**opts)
    assert captured==[baseline["quality"]["sets_per_rotation"]]
    assert [x for x in actual['quality']['limitations'] if x['code']=='focus_limit']==focus_dose_limits(actual,baseline,p.focus)

def test_many_focuses_keep_balanced_base_and_disclose_competing_priorities():
    baseline=plan('advanced','gain_muscle')
    result=plan('advanced','gain_muscle',('arms','legs','glutes','belly','chest','back'))
    assert [signature(d) for d in baseline['days']]==[signature(d) for d in result['days']]
    assert sum(x['code']=='focus_limit' for x in result['quality']['limitations'])==6
