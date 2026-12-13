from backend.seed.retail_state_sources import indexed_documents, parse_html, norm


def test_source_identity_keeps_decimal_percentage_and_package_distinct():
    assert norm('Йогурт 1,8% 100 г')==norm('Йогурт 1.8% 100г')
    assert norm('Йогурт 1.8% 100г')!=norm('Йогурт 18% 100г')
    assert norm('Продукт 1.0кг')!=norm('Продукт 10кг')


def test_redirected_document_cannot_supply_previous_products_storage():
    text='''Творог первый (https://www.perekrestok.ru/cat/1/p/tvorog-1)
L1: ### Условия хранения
L2: Температура хранения мин. 2 ℃ Температура хранения макс. 6 ℃
--------------------------------------------------------------------------------
Паштет второй (https://www.perekrestok.ru/cat/2/p/pastet-2 ; rewritten summary of https://www.perekrestok.ru/product/pastet-2)
L1: Условия хранения
L2: при температуре от 0°С до +25°С
'''
    docs=list(indexed_documents(text))
    assert len(docs)==2
    assert '25' not in docs[0][1]['storage']
    assert '25' in docs[1][1]['storage']


def test_lenta_full_title_is_identity_not_marketing_page_title():
    docs=list(indexed_documents('''Колбаса купить со скидкой 28% (https://lenta.com/product/sausage-1/)
L1: Полное название товара Колбаса Докторская, 400г
L2: Условия хранения При температуре от 0 до +6.
'''))
    assert docs[0][1]['title']=='Колбаса Докторская, 400г'


def test_html_navigation_and_related_products_are_not_product_fields():
    raw='''<nav>Готовый рис замороженный</nav><h1>Филе куриное</h1>
    <div data-param-name="Условия хранения">Мин. температура хранения 0 Макс. температура хранения 4</div>
    <aside>Готов к употреблению</aside><script>готовый</script>'''.encode()
    fields=parse_html(raw,'https://magnit.ru/product/1')
    assert fields['title']=='Филе куриное'
    assert 'готов' not in fields.get('description','')
    assert '4' in fields['storage']


def test_foreign_product_heading_ends_the_current_document():
    docs=list(indexed_documents('''Крупа (https://5ka.ru/product/one)
L1: # Крупа
L2: ## Описание
L3: Сухая крупа.
L4: # Готовый рис
L5: ## Описание
L6: Продукт готов к употреблению.
'''))
    assert 'готов' not in docs[0][1]['description'].lower()
