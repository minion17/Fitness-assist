from datetime import datetime, timezone, timedelta
from conftest import new_user_headers
from test_academy import academy_enabled, call, correct, master, balance

def test_three_course_catalog():
    from backend.core import academy_content as c
    assert list(c.COURSES)==['nutrition','training','recovery']
    assert len(c.LESSONS)==15
    for course in c.COURSES:
        lessons=c.lessons_in(course)
        assert len(lessons)==5
        for l in lessons:
            for mode in l['modes'].values():
                assert len(mode['questions'])==2 and len(mode['exam_questions'])==2 and len(mode['review_questions'])==1
                ids=mode['questions']+mode['exam_questions']+mode['review_questions']
                assert len(set(ids))==5 and len({c.question(q)['prompt'] for q in ids})==5
                assert mode['sources'] and all(s.startswith('https://') for s in mode['sources'])
        assert any(all(c.question(q)['safety_critical'] for q in l['modes']['standard']['exam_questions']) for l in lessons)

def test_complete_all_tracks_with_one_time_reward(client, academy_enabled, monkeypatch):
    from backend.core import clock
    now=[datetime(2026,1,1,12,tzinfo=timezone.utc)]
    monkeypatch.setattr(clock,'now',lambda:now[0])
    h=new_user_headers()
    for i,course in enumerate(['nutrition','training','recovery'],1):
        a=master(client,h,course)
        qs=a['questions'];critical=next(q['id'] for q in qs if q['safety_critical'])
        fail=call(client,h,'POST',f"/exams/{a['attempt_id']}/submit",{'answers':correct(qs,wrong=[critical])})
        assert fail['score']==4 and not fail['passed'] and fail['awarded']==0
        retry=call(client,h,'POST','/exams/start',{'course_id':course,'mode':'standard'})
        done=call(client,h,'POST',f"/exams/{retry['attempt_id']}/submit",{'answers':correct(retry['questions'])})
        assert done['passed'] and done['awarded']==5
        assert done['economy']['pending']==i*5 and done['economy']['xp']==0 and done['economy']['qualified_14']==0
    s=call(client,h,'GET','')
    assert s['completed_count']==3 and s['all_badges'] and all(c['badge_earned'] for c in s['courses'])
    now[0]+=timedelta(days=2)
    b=balance(client,h)
    assert (b['xp'],b['available'],b['pending'],b['qualified_14'])==(0,20,0,0)
    from backend.core import academy_content as content
    monkeypatch.setattr(content,'VERSION','2027-01-01.1')  # revision must not reset the course entitlement
    a=master(client,h,'recovery');done=call(client,h,'POST',f"/exams/{a['attempt_id']}/submit",{'answers':correct(a['questions'])})
    assert done['passed'] and done['awarded']==0
    assert balance(client,h)['available']==20
    assert len(call(client,h,'GET','/reviews')['due'])==15

def test_preview_not_enabled_for_nonlocal_db(academy_enabled,monkeypatch):
    from backend.core.config import settings
    from backend.database.academy import enabled
    monkeypatch.setattr(settings,'database_url','postgresql+asyncpg://user:pass@db.invalid/academy_xp_test')
    assert not enabled()
