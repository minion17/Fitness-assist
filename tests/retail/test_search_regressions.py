"""User-visible failures reproduced by the frozen 20-day diary audit."""
import pytest
from sqlalchemy import select


@pytest.fixture(scope='module')
def audit_products(client):
    from backend.database.db import SessionLocal
    from backend.database.models import Product
    names = [
        'Томаты свежие', 'Томаты Помидорка в собственном соку',
        'Мёд натуральный цветочный 250г', 'Медальоны из минтая с брокколи зам., 200г',
        'Хлеб Schar Pan blanco без глютена нарезка 250г', 'Хлебцы Dr.Korner рисовые без глютена 100г',
        'Лосось Мурманск стейк охлажденный', 'Лосось Mare рубленый подкопченный 150г',
        'Томаты протертые',
        'Зелёный чай Весенний жасмин 50г', 'Черный чай Земляника со сливками 100г',
        'Напиток чайный Вкус & Польза Ромашка 20х1г', 'Хлопья Увелка Овсяные Тонкие 400г',
        'Апельсины свежие', 'Йогурт апельсин 2%',
        'Сыр творожный Hochland сливочный 60%', 'Хлебцы Dr.Korner Три злака',
        "Хлеб тостовый Harry's American Sandwich", 'Продукт кисломолочный ISEY SKYR Натуральный 1.5%',
        'Сайра натуральная', 'Творог 2% 180г', 'Творог 5% 200г', 'Творог 4,2% 130г',
        'Макароны Makfa Спагетти 400г', 'Макароны Makfa Рожки 450г',
        'Яйца куриные С1', 'Яйца куриные копченые', 'Яйца перепелиные копченые',
        'Филе индейки охлажденное', 'Филе индейки запеченное',
        'Грудка куриная охлажденная без кожи', 'Грудка куриная варено-копченая',
        'Грудка куриная отварная', 'Грудка куриная запеченная',
        'Сосиски из куриной грудки варёные', 'Колбаса варёная из куриной грудки',
        'Напиток овсяный Nemoloko классический 3.2% 1л', 'Напиток Добрый Cola газированный 500мл',
        'Сок Добрый Яблоко 1л',
        'Кофейный напиток 3в1 Maccoffee Original 20г', 'Чай Весенний жасмин 25пак 50г',
        'Пельмени Sибирская Коллекция 4 вида мяса 700г',
        'Сыр Моцарелла Фиор ди латте', 'Кукуруза сахарная', 'Сыр с морской солью',
        'Рис для суши', 'Сардельки с горчицей', 'Тофу паста с томатом',
        'Окорочок с соевым соусом', 'Творог для сырников', 'Сосиски Мираторг с беконом',
        'Гречка отварная', 'Гречка сухая ядрица', 'Кефир 1% 200г', 'Кефир 1.5% 1000г',
        'Творог детский классический с 6 месяцев Агуша 4.5% 100г',
        'Сыр мягкий Bonfesto Моцарелла 1 шарик 45%, 100г',
        'Колбаса варёно-копчёная Черкизово Балыковая 150г',
        'Молоко кокосовое Aroy-D 250мл',
    ]
    async def add():
        async with SessionLocal() as session:
            for name in names:
                if not await session.scalar(select(Product.id).where(Product.name == name, Product.brand == 'Audit regression')):
                    session.add(Product(name=name, brand='Audit regression', kcal=100, protein_g=5, fat_g=2, carbs_g=10))
            await session.commit()
    client.portal.call(add)
    return names


def names(client, query):
    response=client.get('/api/products/search', params={'q':query,'quiet':True})
    assert response.status_code==200
    return [p['name'] for p in response.json()]


@pytest.mark.parametrize('query,expected',[
    ('сыр хохланд творожный','Сыр творожный Hochland сливочный 60%'),
    ('хлебцы доктор корнер','Хлебцы Dr.Korner Три злака'),
    ('хлеб тостовый харрис',"Хлеб тостовый Harry's American Sandwich"),
    ('скайр натуральный','Продукт кисломолочный ISEY SKYR Натуральный 1.5%'),
])
def test_brand_and_product_aliases(client,audit_products,query,expected):
    assert expected in names(client,query)[:5]


def test_plain_fruit_and_vegetable_precede_ingredients(client,audit_products):
    tomatoes=names(client,'помидор')
    assert tomatoes.index('Томаты свежие') < tomatoes.index('Томаты Помидорка в собственном соку')
    oranges=names(client,'апельсин')
    assert oranges.index('Апельсины свежие') < oranges.index('Йогурт апельсин 2%')


@pytest.mark.parametrize('query', ['творог 2','творог 2%'])
def test_fat_is_not_package_weight_or_decimal_suffix(client,audit_products,query):
    rows=names(client,query)
    assert 'Творог 2% 180г' in rows
    assert 'Творог 5% 200г' not in rows
    assert 'Творог 4,2% 130г' not in rows


def test_spaghetti_does_not_expand_to_every_pasta_shape(client,audit_products):
    rows=names(client,'макароны макфа спагетти')
    assert 'Макароны Makfa Спагетти 400г' in rows[:5]
    assert 'Макароны Makfa Рожки 450г' not in rows


def test_plain_eggs_and_raw_meat_precede_processed_versions(client,audit_products):
    eggs=names(client,'яйца')
    assert eggs.index('Яйца куриные С1') < eggs.index('Яйца куриные копченые')
    turkey=names(client,'филе индейки')
    assert turkey.index('Филе индейки охлажденное') < turkey.index('Филе индейки запеченное')
    chicken=names(client,'куриная грудка')
    assert chicken.index('Грудка куриная охлажденная без кожи') < chicken.index('Грудка куриная варено-копченая')


def test_cooked_request_survives_fuzzy_fallback(client,audit_products):
    boiled=names(client,'куриная грудка вареная')
    assert 'Грудка куриная отварная' in boiled
    assert 'Грудка куриная варено-копченая' not in boiled
    assert 'Грудка куриная охлажденная без кожи' not in boiled
    assert 'Сосиски из куриной грудки варёные' not in boiled
    assert 'Колбаса варёная из куриной грудки' not in boiled
    assert 'Грудка куриная запеченная' in names(client,'куриная грудка запеченная')


@pytest.mark.parametrize('query,wrong',[
    ('латте','Сыр Моцарелла Фиор ди латте'),('сахар','Кукуруза сахарная'),
    ('соль','Сыр с морской солью'),('сушки','Рис для суши'),
    ('горчица','Сардельки с горчицей'),('томатная паста','Тофу паста с томатом'),
    ('соевый соус','Окорочок с соевым соусом'),('сырники','Творог для сырников'),
    ('бекон мираторг','Сосиски Мираторг с беконом'),('скайр натуральный','Сайра натуральная'),
])
def test_ingredient_or_different_food_is_not_a_match(client,audit_products,query,wrong):
    assert wrong not in names(client,query)


def test_package_quantity_is_not_fat_percentage():
    from backend.core.search import fat_percentage
    assert fat_percentage('молоко 1л') is None
    assert fat_percentage('сливки 200 мл') is None
    assert fat_percentage('творог 2% 200г') == '2'
    assert fat_percentage('молоко 3.4-6%') is None


@pytest.mark.parametrize('query,expected',[
    ('творог с 6 месяцев 4.5%','4.5'),
    ('сыр 1 шарик 45%','45'),
    ('сыр 6 месяцев 43%','43'),
    ('сыр 12 мес.,100 г',None),
])
def test_age_and_maturity_are_not_fat(query,expected):
    from backend.core.search import fat_percentage
    assert fat_percentage(query)==expected


@pytest.mark.parametrize('label',[
    'Творог детский классический с 6 месяцев Агуша 4.5% 100г',
    'Сыр мягкий Bonfesto Моцарелла 1 шарик 45%, 100г',
    'Колбаса варёно-копчёная Черкизово Балыковая 150г',
    'Молоко кокосовое Aroy-D 250мл',
])
def test_full_label_finds_its_product_first(client,audit_products,label):
    assert names(client,label)[0]==label
    assert names(client,label+' Audit regression')[0]==label


def test_literal_identity_does_not_accept_short_prefixes():
    from backend.core.search import literal_product_match
    assert literal_product_match('Молоко кокосовое 250мл','Молоко кокосовое 250мл')
    assert not literal_product_match('рис готовый','Рис готовый с овощами')
    assert not literal_product_match('грудка вареная','Грудка варено-копченая')
    label='Филе куриной грудки особого приготовления с овощами в соусе производителя Зелёная Линия охлаждённое, 250г'
    assert literal_product_match(label[:100].rsplit(' ',1)[0],label)


def test_package_quantity_does_not_break_search(client,audit_products):
    assert 'Творог 2% 180г' in names(client,'творог 180 г')
    assert 'Творог 5% 200г' in names(client,'творог 180 г')
    assert 'Творог 5% 200г' not in names(client,'творог упаковка 180 г')


def test_relevance_keeps_history_inside_equivalent_tiers():
    from backend.core.search import relevance_tier
    assert relevance_tier('яйца','Яйца куриные С1') < relevance_tier('яйца','Яйца куриные копченые')
    assert relevance_tier('грудка куриная','Грудка куриная сырая') == relevance_tier('грудка куриная','Грудка куриная охлажденная')


def test_raw_request_matches_chilled_meat(client,audit_products):
    rows=names(client,'куриная грудка сырая')
    assert 'Грудка куриная охлажденная без кожи' in rows
    assert 'Грудка куриная запеченная' not in rows


def test_plant_milk_and_cola_spelling(client,audit_products):
    assert 'Напиток овсяный Nemoloko классический 3.2% 1л' in names(client,'молоко овсяное немолоко')
    assert 'Напиток Добрый Cola газированный 500мл' in names(client,'кола добрый')


def test_apple_juice_adjective_and_label_name(client,audit_products):
    assert 'Сок Добрый Яблоко 1л' in names(client,'сок добрый яблочный')


def test_salted_fish_is_not_raw_and_generic_fish_does_not_assume_salt_state():
    from backend.core.search import candidate_allowed,relevance_tier
    assert not candidate_allowed('семга сырая','Сёмга слабосоленая')
    assert relevance_tier('сельдь филе','Сельдь слабосоленая филе') == relevance_tier('сельдь филе','Сельдь Vici филе традиционное')


def test_egg_grade_and_wrong_layout_tokens():
    from backend.core.search import query_words, alternatives
    assert query_words('яйца с1') == ['яйца', 'с1']
    assert any('яблок' in group for group in alternatives('z,kjrj'))


@pytest.mark.parametrize('text,expected',[
    ('кофе 3в1',['кофе','3в1']),
    ('чай 25пак',['чай','25пак']),
    ('пельмени sибирская',['пельмени','sибирская']),
])
def test_package_notation_and_mixed_script_brand_stay_whole(text,expected):
    from backend.core.search import query_words
    assert query_words(text)==expected


def test_new_package_and_brand_names_are_searchable(client,audit_products):
    assert 'Кофейный напиток 3в1 Maccoffee Original 20г' in names(client,'кофейный напиток 3в1 maccoffee original 20г')
    assert 'Чай Весенний жасмин 25пак 50г' in names(client,'чай весенний жасмин 25пак 50г')
    assert 'Пельмени Sибирская Коллекция 4 вида мяса 700г' in names(client,'пельмени сибирская коллекция 4 вида мяса 700г')


def test_explicit_dry_and_fresh_states_reject_frozen_abbreviations():
    from backend.core.search import candidate_allowed
    assert not candidate_allowed('гречка сухая', 'Гречка с грибами и овощами, зам.')
    assert not candidate_allowed('клубника свежая', 'Клубника зам. 300г')
    assert candidate_allowed('куриная грудка сырая', 'Грудка куриная замороженная')
    assert candidate_allowed('гречка сухая', 'Крупа гречневая ядрица')


def test_common_foods_do_not_match_other_subjects_or_prepared_dry_grain():
    from backend.core.search import candidate_allowed, relevance_tier
    assert not candidate_allowed('семга сырая', 'Йогурт Семол Греческий 4%, 250г')
    assert not candidate_allowed('овсянка', 'Мука овсяная')
    assert candidate_allowed('овсянка', 'Хлопья овсяные Геркулес')
    assert not candidate_allowed('гречка сухая', 'Гречка Cook Chart По-Купечески охлаждённая, 200г')
    assert not candidate_allowed('гречка сухая', 'Гречка Raisad гарнир с овощами по-домашнему, 200г')
    assert relevance_tier('рис','Рис длиннозерный') < relevance_tier('рис','Рис с овощами')
    assert relevance_tier('банан','Бананы мини') < relevance_tier('банан','Банан в шоколаде')


@pytest.mark.parametrize('query,name', [
    ('чай', 'Зелёный чай Весенний жасмин 50г'),
    ('чай', 'Черный чай Земляника со сливками 100г'),
    ('чай', 'Напиток чайный Вкус & Польза Ромашка 20х1г'),
    ('овсянка', 'Хлопья Увелка Овсяные Тонкие 400г'),
    ('овсянка', 'Хлопья Русский Продукт Овсяные Геркулес Нежный 450г'),
])
def test_common_food_subject_survives_brand_word_order(query, name):
    from backend.core.search import candidate_allowed
    assert candidate_allowed(query, name)


@pytest.mark.parametrize('name', [
    'Печенье овсяное с хлопьями', 'Хлопья кукурузные с овсяными отрубями',
    'Напиток овсяный', 'Мука овсяная',
])
def test_oatmeal_does_not_expand_to_other_oat_products(name):
    from backend.core.search import candidate_allowed
    assert not candidate_allowed('овсянка', name)


def test_brand_word_order_through_search_api(client, audit_products):
    tea = names(client, 'чай')
    assert 'Зелёный чай Весенний жасмин 50г' in tea
    assert 'Черный чай Земляника со сливками 100г' in tea
    assert 'Напиток чайный Вкус & Польза Ромашка 20х1г' in tea
    assert 'Хлопья Увелка Овсяные Тонкие 400г' in names(client, 'овсянка')


@pytest.mark.parametrize('query,name', [
    ('мёд', 'Медальоны из минтая с брокколи зам., 200г'),
    ('мед', 'Томаты Бархатный мед Узбекистан сладкие 300г'),
    ('мед', 'Хлопья кукурузные мед и корица 250г'),
    ('хлеб без глютена', 'Хлебцы Dr.Korner рисовые без глютена 100г'),
    ('хлеб', "Филе куриной грудки 'Мясной хлеб' с паприкой"),
    ('лосось свежий', 'Лосось Mare рубленый подкопченный 150г'),
    ('помидоры свежие', 'Томаты протертые'),
    ('рыба свежая', 'Рыба угольная стейк жареный'),
])
def test_explicit_food_and_fresh_state_reject_lookalikes(query, name):
    from backend.core.search import candidate_allowed
    assert not candidate_allowed(query, name)


@pytest.mark.parametrize('query,name', [
    ('мед', 'Мёд натуральный цветочный 250г'),
    ('мед', 'Мед Вкус & Польза Цветочный натуральный 250г'),
    ('хлеб без глютена', 'Хлеб Schar Pan blanco без глютена нарезка 250г'),
    ('хлеб', 'Батон Нижегородский хлеб нарезной 400г'),
    ('хлеб', 'Лаваш Рижский хлеб армянский 300г'),
    ('хлебцы без глютена', 'Хлебцы Dr.Korner рисовые без глютена 100г'),
    ('медальоны', 'Медальоны из минтая зам. 200г'),
    ('лосось свежий', 'Лосось Мурманск стейк охлажденный'),
    ('фарш свежий', 'Фарш говяжий охлажденный'),
    ('лосось копченый', 'Лосось Mare рубленый подкопченный 150г'),
])
def test_specific_food_queries_remain_available(query, name):
    from backend.core.search import candidate_allowed
    assert candidate_allowed(query, name)


@pytest.mark.parametrize('query,expected,rejected', [
    ('мёд', 'Мёд натуральный цветочный 250г', 'Медальоны из минтая с брокколи зам., 200г'),
    ('хлеб без глютена', 'Хлеб Schar Pan blanco без глютена нарезка 250г', 'Хлебцы Dr.Korner рисовые без глютена 100г'),
    ('лосось свежий', 'Лосось Мурманск стейк охлажденный', 'Лосось Mare рубленый подкопченный 150г'),
    ('свежий лосось', 'Лосось Мурманск стейк охлажденный', 'Лосось Mare рубленый подкопченный 150г'),
    ('помидоры свежие', 'Томаты свежие', 'Томаты протертые'),
])
def test_specific_food_filters_through_search_api(client, audit_products, query, expected, rejected):
    result = names(client, query)
    assert expected in result
    assert rejected not in result


@pytest.mark.parametrize('query', ['лосось свежий', 'свежий лосось'])
@pytest.mark.parametrize('name', [
    'Икра кеты лососевая охл., вес',
    'Оливки Fragata с лососем 200г',
    'Филе-кусочки сельди Аля-лосось в майонезе 300г',
])
def test_fresh_salmon_is_not_caviar_or_an_ingredient(query, name):
    from backend.core.search import candidate_allowed
    assert not candidate_allowed(query, name)


@pytest.mark.parametrize('query,name', [
    ('шампиньоны свежие', "Шампиньоны маринованные 'Пикантные'"),
    ('лосось сырой', 'Лосось маринованный 200г'),
    ('клубника свежая', 'Клубника дробленая с сахаром'),
    ('тыква свежая', 'Семена тыквенные очищенные'),
    ('тыква свежая', 'Хлебцы с тыквой и морковью'),
])
def test_fresh_ingredient_is_not_pickles_sweetened_fruit_or_seeds(query, name):
    from backend.core.search import candidate_allowed
    assert not candidate_allowed(query, name)


@pytest.mark.parametrize('query,name', [
    ('тыква свежая', 'Тыква столовая свежая нарезанная 500г'),
    ('шампиньоны свежие', 'Шампиньоны свежие 250г'),
    ('клубника свежая', 'Клубника мытая, Фрешбар'),
    ('лосось маринованный', 'Лосось маринованный 200г'),
    ('семена тыквенные', 'Семена тыквенные очищенные'),
])
def test_fresh_and_prepared_foods_keep_their_own_search(query, name):
    from backend.core.search import candidate_allowed
    assert candidate_allowed(query, name)


@pytest.mark.parametrize('name', ['Капуста брокколи быстрозам., 1 кг', 'Филе минтая с/м 500г', 'Морковь мини, зам'])
def test_frozen_abbreviations_are_not_fresh(name):
    from backend.core.search import candidate_allowed
    assert not candidate_allowed('продукт свежий',name)
    assert candidate_allowed('продукт замороженный',name)


def test_dry_mix_is_not_a_ready_side_dish():
    from backend.core.search import candidate_allowed
    name="Рис Басмати с овощами 'Бириани', сухая смесь для приготовления"
    assert candidate_allowed('рис сухой',name)
    assert not candidate_allowed('рис готовый',name)
    assert candidate_allowed('рис готовый','Рис с овощами, готовый замороженный')
    assert not candidate_allowed('рис сухой','Рис с овощами, готовый замороженный')


def test_sous_vide_is_not_raw_chicken():
    from backend.core.search import candidate_allowed
    name="Филе куриной грудки 'Лимонный перец', готовое су-вид охлажденное"
    assert not candidate_allowed('куриная грудка сырая',name)
    assert not candidate_allowed('куриная грудка свежая',name)
    assert candidate_allowed('куриная грудка готовая',name)


def test_frozen_query_aliases_do_not_turn_ice_cream_into_frozen_fish():
    from backend.core.search import variants, candidate_allowed
    assert 'заморож' in variants('замороженная')
    assert 'заморож' not in variants('мороженое')
    assert not candidate_allowed('мороженое','Филе минтая мороженое 500г')
    assert candidate_allowed('мороженое','Мороженое пломбир 15%')


def test_ready_qualifier_preserves_cakes_and_prepared_salads():
    from backend.core.search import candidate_allowed
    assert candidate_allowed('торт медовик готовый','Торт Мэри Медовик, 500г')
    assert candidate_allowed('салат готовый цезарь с курицей','Салат Цезарь с курицей')
    assert not candidate_allowed('салат готовый','Салат Айсберг 400г')
    assert not candidate_allowed('торт готовый','Смесь для торта Медовик 500г')


def test_pan_fried_food_is_still_cooked():
    from backend.core.search import candidate_allowed
    name='Минтай обжаренный с овощами'
    assert not candidate_allowed('минтай сырой',name)
    assert not candidate_allowed('минтай свежий',name)
    assert candidate_allowed('минтай готовый',name)


@pytest.mark.parametrize('fresh,ready,name', [
    ('морковь свежая','морковь готовая','Морковь по-корейски, 500 г'),
    ('капуста свежая','капуста готовая','Капуста кимчи острая, 80 г'),
])
def test_prepared_vegetable_snack_is_not_plain_fresh_vegetable(fresh, ready, name):
    from backend.core.search import candidate_allowed
    assert not candidate_allowed(fresh,name)
    assert candidate_allowed(ready,name)
    assert candidate_allowed(name,name)


def test_kimchi_spice_does_not_prove_chicken_is_ready():
    from backend.core.search import candidate_allowed
    assert not candidate_allowed('куриная грудка готовая','Филе куриной грудки Кимчи')
    assert candidate_allowed('куриная грудка готовая','Филе куриной грудки Кимчи, готовое су-вид охлажденное')
