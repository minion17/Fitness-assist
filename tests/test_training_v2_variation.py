from test_training_intent import catalog, profile
from backend.core.training_intent import build_preview, MACHINE_SOURCES

GEAR={'Штанга','Стойки','Скамья','Гантели','Гантель','Турник','Брусья','Гиря','Гири','Резина','Платформа'}

def plan(level,goal,focus=()):
    p=profile(level,3,90);p.focus=list(focus);p.pushups='gt20';p.pullups='gt10';p.squats='gt30'
    return build_preview(p,catalog(),goal=goal,priority='none',equipment=GEAR,machine_access={'level':'many','types':list(MACHINE_SOURCES)})

def signature(day):return tuple((e['source_id'],e['sets'],e['reps']) for e in day['exercises'])

def test_advanced_general_has_deliberate_distinct_days_and_goal_dose():
    gain=plan('advanced','gain_muscle');loss=plan('advanced','lose_fat');mid=plan('intermediate','gain_muscle')
    assert len({signature(d) for d in gain['days']})==3
    assert [signature(d) for d in gain['days']]!=[signature(d) for d in loss['days']]
    assert [signature(d) for d in gain['days']]!=[signature(d) for d in mid['days']]
    assert all(d['estimated_minutes']<=90 for d in gain['days'])
    assert sum(e['sets'] for d in gain['days'] for e in d['exercises'])>=sum(e['sets'] for d in loss['days'] for e in d['exercises'])


def test_requested_core_focus_is_not_silently_discarded():
    baseline=plan('advanced','gain_muscle');focused=plan('advanced','gain_muscle',('belly',))
    assert [signature(d) for d in baseline['days']]!=[signature(d) for d in focused['days']]
    assert focused['quality']['sets_per_rotation'].get('core',0)>0
