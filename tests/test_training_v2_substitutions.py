from types import SimpleNamespace as E
from backend.core.training_substitutions import compatible_substitutes


def ex(id, sid, equipment, difficulty='beginner', body=False, name=None):
    return E(id=id,source_id=sid,equipment=equipment,owner_user_id=None,difficulty=difficulty,is_bodyweight=body,name=name or sid,category='strength')


def test_only_same_role_confirmed_equipment_and_ability():
    base=ex(1,'Pullups',['Турник'],body=True)
    rows=[ex(2,'Wide-Grip_Lat_Pulldown',['Блок']),ex(3,'Band_Assisted_Pull-Up',['Турник','Резина'],body=True),ex(4,'Bent_Over_Barbell_Row',['Штанга']),ex(5,'Pushups',[],body=True)]
    profile=E(experience='advanced',pullups='gt10',pushups='gt20',injury=None)
    assert compatible_substitutes(base,rows,profile,{'equipment':['Турник'],'priority':'pullups'})==[]
    assert [x.id for x in compatible_substitutes(base,rows,profile,{'equipment':['Турник','Резина'],'priority':'pullups'})]==[3]
    assert compatible_substitutes(base,rows,profile,{'equipment':['Турник','Блок'],'priority':'pullups','machine_access':{'level':'many','types':['seated_row']}})==[]
    assert [x.id for x in compatible_substitutes(base,rows,profile,{'equipment':['Турник','Блок'],'priority':'pullups','machine_access':{'level':'few','types':['lat_pulldown']}})]==[2]
    profile.injury='shoulders'
    assert compatible_substitutes(base,rows,profile,{'equipment':['Турник','Резина']})==[]


def test_dumbbell_squat_options_do_not_require_barbell_or_machine():
    base=ex(1,'Dumbbell_Squat',['Гантели'])
    rows=[ex(2,'Leg_Press',['Тренажёр']),ex(3,'Barbell_Squat',['Штанга']),ex(4,'Goblet_Squat',['Гантели']),ex(5,'Bodyweight_Squat',[],body=True)]
    profile=E(experience='advanced',injury=None)
    assert [x.id for x in compatible_substitutes(base,rows,profile,{'equipment':['Гантели']})]==[4,5]
