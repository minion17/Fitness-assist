import pytest
from backend.core.product_state import classify_source_state, reviewed_product_states, state_search_aliases


def proof(storage=None, preparation=None):
 return {'url':'https://vkusvill.ru/goods/example-1/','state_review':{'checked_date':'2026-12-13','method':'official_product_fields','storage_state':storage,'preparation_state':preparation}}


@pytest.mark.parametrize('storage,expected',[
 ('Хранить при температуре от -18 до -18 C°','frozen'),
 ('При температуре от +2 до +6.','chilled'),
 ('Хранить при температуре от 1 до 25 C°','ambient'),
 ('Срок годности 365 дней; влажность от 75 до 85%.',None),
 ('Мин. температура хранения, °C 0 Макс. температура хранения, °C -18',None),
])
def test_storage_requires_product_temperature_evidence(storage,expected):
 assert classify_source_state({'title':'Продукт','storage':storage})['storage_state']==expected


def test_frozen_ready_meal_has_independent_states():
 r=classify_source_state({'title':'Рис с овощами, зам.','description':'Рис уже приготовлен и затем заморожен.','storage':'Хранить при температуре от -18 до -18 C°'})
 assert r['storage_state']=='frozen'
 assert r['preparation_state']=='ready'


def test_instruction_to_cook_is_not_a_ready_product():
 r=classify_source_state({'title':'Утка для тушения','instructions':'Готовить до полной готовности.'})
 assert r['preparation_state']=='requires_cooking'


def test_recipe_about_a_side_dish_does_not_make_meat_ready():
 r=classify_source_state({'title':'Филе куриное','description':'Для гарнира используйте готовый рис.','storage':'При температуре от 0 до 4 C°'})
 assert r['preparation_state'] is None


def test_ambiguous_source_ready_and_requires_cooking_is_not_published_as_ready():
 r=classify_source_state({'title':'Полуфабрикат','description':'Продукт полностью готов.','instructions':'Жарить до полной готовности.'})
 assert r['preparation_state'] is None
 assert 'preparation_conflict' in r['issues']


def test_consensus_accepts_only_reviewed_known_states():
 assert reviewed_product_states([proof('frozen','ready'),proof('frozen',None)])=={'storage_state':'frozen','preparation_state':'ready','state_conflict':False}
 assert reviewed_product_states([{'state_review':{'storage_state':'frozen'}}])['storage_state'] is None
 assert reviewed_product_states([proof('magic','unspecified')])['storage_state'] is None


def test_conflicting_storage_does_not_become_a_certainty():
 r=reviewed_product_states([proof('frozen','ready'),proof('chilled','ready')])
 assert r=={'storage_state':None,'preparation_state':'ready','state_conflict':True}


def test_aliases_do_not_call_ambient_food_fresh_or_dry_grains_ready():
 assert 'замороженный' in state_search_aliases([proof('frozen')])
 aliases=state_search_aliases([proof('ambient','requires_cooking')])
 assert 'свежий' not in aliases and 'готовый' not in aliases


def test_retailer_temperature_labels_can_follow_the_noun():
 r=classify_source_state({'title':'Творог','storage':'Срок хранения макс. 10 дней Температура хранения макс. 6 ℃ Температура хранения мин. 2 ℃'})
 assert r['storage_state']=='chilled'
 assert r['temperature_ranges_c']==[[2.0,6.0]]


def test_search_uses_proven_storage_even_when_title_omits_it():
 from backend.core.search import candidate_allowed
 assert candidate_allowed('тыква замороженная','Тыква кубиками Айс',storage_state='frozen')
 assert not candidate_allowed('тыква свежая','Тыква кубиками Айс',storage_state='frozen')
 assert not candidate_allowed('тыква замороженная','Тыква кубиками',storage_state='chilled')


def test_proven_cooking_requirement_blocks_ready_word_guess():
 from backend.core.search import candidate_allowed
 assert not candidate_allowed('рис готовый','Рис готовится за пять минут',preparation_state='requires_cooking')
 assert candidate_allowed('куриная грудка готовая','Филе куриное',preparation_state='ready')
 assert not candidate_allowed('куриная грудка сырая','Филе куриное',preparation_state='ready')


def test_ready_drink_source_fact_overrides_missing_ready_word():
 from backend.core.search import candidate_allowed
 assert candidate_allowed('кофе готовый','Кофе с молоком',preparation_state='ready')


def test_ice_cream_flavour_of_curds_is_not_frozen_storage():
 r=classify_source_state({'title':'Продукт творожный мороженое грецкий орех и карамель','storage':'Хранить при температуре от 2 до 6 C°'})
 assert r['storage_state']=='chilled'
 assert not r['issues']


def test_unicode_minus_is_preserved_in_retailer_temperatures():
 r=classify_source_state({'title':'Продукт','storage':'Температура хранения мин. –18 ℃ Температура хранения макс. –18 ℃'})
 assert r['storage_state']=='frozen'


def test_inverted_source_range_is_flagged_and_never_published_as_valid():
 r=classify_source_state({'title':'Смесь замороженная','storage':'Температура хранения мин. -18 ℃ Температура хранения макс. -27 ℃'})
 assert r['storage_state']=='frozen'  # the title supports freezing independently
 assert r['temperature_ranges_c']==[]
 assert 'invalid_temperature_range' in r['issues']


def test_opened_storage_does_not_override_unopened_product():
 r=classify_source_state({'storage':'Хранить при температуре от 5 до 20 °C. После вскрытия хранить при температуре от 2 до 6 °C.'})
 assert r['storage_state']=='ambient'
 assert classify_source_state({'storage':'После вскрытия хранить при температуре от 2 до 6 °C.'})['storage_state'] is None


def test_explicit_celsius_tolerance_is_a_temperature_not_humidity():
 assert classify_source_state({'storage':'До вскрытия (4±2)°С.'})['storage_state']=='chilled'
 assert classify_source_state({'storage':'Влажность (75±5)%.'})['storage_state'] is None


def test_ready_to_fry_is_not_ready_to_eat():
 r=classify_source_state({'title':'Котлеты готовые к жарке'})
 assert r['preparation_state']=='requires_cooking'


def test_cooked_ingredient_flavour_is_not_a_cooked_product():
 assert classify_source_state({'title':'Рис быстрого приготовления со вкусом тушёной курицы'})['preparation_state'] is None
 assert classify_source_state({'title':'Картофель фри предобжаренный'})['preparation_state'] is None


def test_ready_after_boiling_instructions_does_not_mean_ready_as_sold():
 instructions='Варите 6 минут. После варки продукт готов к употреблению.'
 r=classify_source_state({'title':'Лапша рисовая','description':'Вкусная лапша. '+instructions,'instructions':'Как приготовить '+instructions})
 assert r['preparation_state']=='requires_cooking'
 assert classify_source_state({'title':'Чечевица','description':'В готовом к употреблению виде напоминает вареный горох.'})['preparation_state'] is None
