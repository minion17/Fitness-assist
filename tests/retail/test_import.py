import unittest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from backend.database.models import Product
from backend.seed.retail_import import import_products
from backend.api.quick_food import product_out

class ImportTests(unittest.TestCase):
 def setUp(self):
  self.engine=create_engine('sqlite://');Product.__table__.create(self.engine);self.s=Session(self.engine)
 def tearDown(self):self.s.close();self.engine.dispose()
 def row(self,**extra):
  return dict(retail_key='stable-a',name='Гречка Тест 800г',brand='Тест',manufacturer='Тестовый завод',category='Крупы',kcal=350,protein_g=12,fat_g=3,carbs_g=65,sugar_g=0,salt_g=None,fiber_g=None,barcode=None,nutrition_basis='100 g',sources=[dict(store='Магнит',url='https://magnit.ru/product/1',basis='100 g',checked_date='2026-12-02')],review_state='source_checked',**extra)
 def test_idempotent_and_metadata_preserved(self):
  self.assertEqual(import_products(self.s,[self.row()])['added'],1);self.s.commit()
  self.assertEqual(import_products(self.s,[self.row()])['added'],0);self.s.commit()
  products=list(self.s.scalars(select(Product)));self.assertEqual(len(products),1)
  dto=product_out(products[0]);self.assertEqual(dto['stores'],['Магнит']);self.assertEqual(dto['sugar_g'],0);self.assertIsNone(dto['fiber_g']);self.assertEqual(dto['manufacturer'],'Тестовый завод')
 def test_reviewed_aliases_update_without_duplicating_food(self):
  row=self.row();import_products(self.s,[row]);self.s.commit()
  row['search_aliases']=['Крупа гречневая']
  self.assertEqual(import_products(self.s,[row])['updated'],1);self.s.commit()
  p=self.s.scalar(select(Product));self.assertIn('крупа гречневая',p.search_text)
  self.assertEqual(p.name,row['name']);self.assertEqual(p.kcal,row['kcal'])
  self.assertEqual(import_products(self.s,[row])['unchanged'],1)
  row['search_aliases']='not a list'
  from backend.seed.retail_import import validate
  with self.assertRaises(ValueError):validate([row])
 def test_state_evidence_updates_search_and_output_without_changing_food(self):
  row=self.row();import_products(self.s,[row]);self.s.commit()
  pid=self.s.scalar(select(Product.id))
  row['sources'][0]['state_review']={'checked_date':'2026-12-13','method':'official_product_scoped_fields','storage_state':'frozen','preparation_state':'ready'}
  self.assertEqual(import_products(self.s,[row])['updated'],1);self.s.commit()
  p=self.s.get(Product,pid);dto=product_out(p)
  self.assertEqual((dto['storage_state'],dto['preparation_state'],dto['state_conflict']),('frozen','ready',False))
  self.assertIn('замороженный',p.search_text);self.assertIn('готовый',p.search_text)
  self.assertEqual((p.name,p.kcal,p.protein_g,p.fat_g,p.carbs_g),(row['name'],350,12,3,65))
  self.assertEqual(import_products(self.s,[row])['unchanged'],1)
 def test_retail_liquid_without_density_is_not_assumed_one(self):
  row=self.row();row['name']='Молоко Тест 2.5% 1л'
  import_products(self.s,[row]);self.s.commit()
  dto=product_out(self.s.scalar(select(Product)))
  self.assertIsNone(dto['ml_g']);self.assertIsNone(dto['tbsp_g'])
 def test_removed_card_is_hidden_without_deleting_history_target(self):
  import_products(self.s,[self.row()]);self.s.commit();import_products(self.s,[]);self.s.commit()
  p=self.s.scalar(select(Product));self.assertIsNotNone(p);self.assertFalse(p.retail_searchable)
 def test_changed_known_nutrition_does_not_overwrite(self):
  import_products(self.s,[self.row()]);self.s.commit();row=self.row();row['fat_g']=9
  result=import_products(self.s,[row]);self.s.commit();p=self.s.scalar(select(Product));self.assertEqual(p.fat_g,3);self.assertFalse(p.retail_searchable);self.assertEqual(result['conflicts'],1)
 def test_incomplete_batch_is_rejected_atomically(self):
  row=self.row();row['carbs_g']=None
  with self.assertRaises(ValueError):import_products(self.s,[self.row(),row])
  self.assertEqual(list(self.s.scalars(select(Product))),[])
 def test_known_optional_nutrient_conflict_is_held(self):
  import_products(self.s,[self.row()]);self.s.commit();row=self.row();row['sugar_g']=2
  result=import_products(self.s,[row]);self.s.commit();p=self.s.scalar(select(Product));self.assertEqual(p.sugar_g,0);self.assertFalse(p.retail_searchable);self.assertEqual(result['conflicts'],1)
 def test_untrusted_source_url_is_rejected(self):
  row=self.row();row['sources']=[{'store':'Магнит','url':'https://magnit.ru.evil.example/product/1','basis':'100 g'}]
  with self.assertRaises(ValueError):import_products(self.s,[row])
 def test_additional_verified_retail_hosts(self):
  for store,host in [('Купер / АШАН','kuper.ru'),('Купер / Перекрёсток','kuper.ru'),('Сойка','shop.soyka.ru'),('Яндекс Лавка / Яндекс Маркет','market.yandex.ru')]:
   row=self.row();row['sources']=[dict(store=store,url='https://'+host+'/product/1',basis='100 g')]
   from backend.seed.retail_import import validate
   validate([row])
   row['sources'][0]['url']='https://'+host+'.evil.example/product/1'
   with self.assertRaises(ValueError):validate([row])
 def test_legacy_product_stays_searchable(self):
  p=Product(name='Свой продукт',kcal=100,protein_g=5,fat_g=5,carbs_g=5);self.s.add(p);self.s.commit()
  import_products(self.s,[]);self.s.commit();self.assertIsNone(p.retail_key);self.assertTrue(p.retail_searchable)
 def test_dry_run_combines_base_and_supplement_before_validation(self):
  import json,subprocess,sys,tempfile
  from pathlib import Path
  with tempfile.TemporaryDirectory() as directory:
   base=Path(directory)/'base.json';extra=Path(directory)/'extra.json'
   base.write_text(json.dumps([self.row()]));row=self.row();row.update(retail_key='stable-b',name='Рис Тест 800г');extra.write_text(json.dumps([row]))
   result=subprocess.run([sys.executable,'-m','backend.seed.retail_import',str(base),'--supplement',str(extra)],capture_output=True,text=True)
   self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(json.loads(result.stdout)['valid_products'],2)
   extra.write_text(json.dumps([self.row()]))
   duplicate=subprocess.run([sys.executable,'-m','backend.seed.retail_import',str(base),'--supplement',str(extra)],capture_output=True,text=True)
   self.assertNotEqual(duplicate.returncode,0)
 def test_reviewed_name_and_category_update_keep_identity(self):
  row=self.row();import_products(self.s,[row]);self.s.commit();pid=self.s.scalar(select(Product.id))
  row.update(name='Гречка Тест готовая замороженная',category='Готовые блюда')
  self.assertEqual(import_products(self.s,[row])['updated'],1);self.s.commit()
  p=self.s.get(Product,pid);self.assertEqual(p.name,row['name']);self.assertEqual(p.category,row['category']);self.assertEqual(p.kcal,350)
  self.assertEqual(import_products(self.s,[row])['unchanged'],1)
 def test_rename_does_not_collide_with_another_product(self):
  row=self.row();import_products(self.s,[row]);self.s.commit()
  self.s.add(Product(name='Другое название',brand='Тест',kcal=100,protein_g=5,fat_g=2,carbs_g=10));self.s.commit()
  row['name']='Другое название'
  self.assertEqual(import_products(self.s,[row])['conflicts'],1)
  p=self.s.scalar(select(Product).where(Product.retail_key=='stable-a'));self.assertFalse(p.retail_searchable);self.assertEqual(p.name,'Гречка Тест 800г')
 def test_review_composes_updates_and_holds_before_import(self):
  from backend.seed.retail_import import apply_review
  a=self.row();b={**a,'retail_key':'stable-b','name':'Рис'}
  revised={**a,'name':'Гречка готовая'}
  self.assertEqual(apply_review([a,b],{'updates':[revised],'hold_keys':['stable-b']}),[revised])
  self.assertEqual(a['name'],'Гречка Тест 800г')
 def test_review_rejects_unknown_and_duplicate_keys(self):
  from backend.seed.retail_import import apply_review
  row=self.row()
  for review in [{'updates':[{**row,'retail_key':'unknown'}]}, {'updates':[row,row]}, {'hold_keys':['unknown']}, {'updates':[row],'hold_keys':['stable-a']}, {'hold_keys':['stable-a','stable-a']}]:
   with self.assertRaises(ValueError):apply_review([row],review)
if __name__=='__main__':unittest.main()
