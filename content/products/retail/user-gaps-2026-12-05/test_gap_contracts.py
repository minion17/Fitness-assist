import sys,unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[4]))
from backend.core.search import variants, matching_query, relevance_tier
from backend.seed.retail_import import validate
class GapContracts(unittest.TestCase):
 def test_legacy_brand_can_find_current_brand_without_changing_facts(self):
  self.assertIn('актибио',variants('активиа'))
  self.assertIn('актибио',variants('activia'))
 def test_everyday_condensed_milk_and_bio_yogurt_names(self):
  self.assertIn('сгущенное',variants('сгущенка'))
  self.assertIn('биойогурт',variants('йогурт'))
 def test_prepared_coffee_request_keeps_no_sugar_qualifier(self):
  self.assertEqual(matching_query("кофе без сахара"),"кофе без сахара")
 def test_raw_salmon_precedes_salted_fillet(self):
  self.assertLess(relevance_tier("семга филе","Сёмга филе охлаждённое"),relevance_tier("семга филе","Семга филе солёная"))
 def row(self,url):
  return dict(retail_key='test-dopdrops',name='Арахисовая паста DopDrops',brand='DopDrops',kcal=550,protein_g=24,fat_g=45,carbs_g=6,sugar_g=None,fiber_g=9,salt_g=None,nutrition_basis='100 g',review_state='source_checked',sources=[dict(store='DopDrops',url=url,basis='100 g')])
 def test_manufacturers_own_shop_is_allowed(self):
  validate([self.row('https://dopdrops.ru/product/arahisovaya-pasta-kremovaya-bez-sahara-1000-g')])
 def test_lookalike_manufacturer_domain_is_rejected(self):
  for url in ['https://dopdrops.ru.evil.example/product/x','http://dopdrops.ru/product/x','https://evil.example/dopdrops.ru']:
   with self.assertRaises(ValueError):validate([self.row(url)])
if __name__=='__main__':unittest.main()
