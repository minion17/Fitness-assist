import unittest
from backend.core.retail_selection import select_card

FIELDS=('kcal','protein_g','fat_g','carbs_g')
class SelectionTests(unittest.TestCase):
 def card(self):
  v=dict(source_record_id='a',store='Магнит',name='Гречка Тест 800г',brand='Тест',manufacturer=None,kcal=350,protein_g=12,fat_g=3,carbs_g=65,sugar_g=None,salt_g=None,fiber_g=None,barcode=None,source_url='https://magnit.ru/product/1',observed_date='2026-12-02')
  return dict(id='test',name=v['name'],brand='Тест',category='Крупы',variants=[v],quality={'status':'complete','identity_cluster':None,'review_hold_reasons':[]})
 def evidence(self):return {'a':{'state':'source_consistent','basis':'100 g','source_url':'https://magnit.ru/product/1','nutrition':dict(kcal=350,protein_g=12,fat_g=3,carbs_g=65)}}
 def test_eligible_retains_missing_extras(self):
  p,reason=select_card(self.card(),self.evidence(),{})
  self.assertIsNone(reason);self.assertIsNone(p['fiber_g']);self.assertEqual(p['stores'],['Магнит'])
 def test_no_evidence_excluded(self):self.assertEqual(select_card(self.card(),{}, {})[1],'no_matching_source_evidence')
 def test_hold_excluded(self):
  c=self.card();c['quality']['review_hold_reasons']=['energy_consistency_review'];self.assertEqual(select_card(c,self.evidence(),{})[1],'source_hold')
 def test_identity_excluded(self):
  c=self.card();c['quality']['identity_cluster']='ambiguous';self.assertEqual(select_card(c,self.evidence(),{})[1],'identity_unresolved')
 def test_missing_not_zero(self):
  c=self.card();c['variants'][0]['carbs_g']=None;self.assertEqual(select_card(c,self.evidence(),{})[1],'incomplete_kbju')
 def test_explicit_source_zero_enrichment(self):
  c=self.card();c['variants'][0]['carbs_g']=None
  ev=self.evidence();ev['a']['nutrition']['carbs_g']=0
  p,reason=select_card(c,ev,{'a':{'carbs_g':0}});self.assertIsNone(reason);self.assertEqual(p['carbs_g'],0)
 def test_conflicting_variants_excluded(self):
  c=self.card();c['variants'].append({**c['variants'][0],'source_record_id':'b','fat_g':5});self.assertEqual(select_card(c,self.evidence(),{})[1],'conflicting_nutrition')
 def test_invalid_barcode_excluded(self):
  c=self.card();c['variants'][0]['barcode']='1234567890123';self.assertEqual(select_card(c,self.evidence(),{})[1],'invalid_barcode')
 def test_wrong_source_url_excluded(self):
  ev=self.evidence();ev['a']['source_url']='https://example.com/other';self.assertEqual(select_card(self.card(),ev,{})[1],'no_matching_source_evidence')
 def test_unchecked_store_not_advertised(self):
  c=self.card();c['variants'].append({**c['variants'][0],'store':'Лента','source_record_id':'b','source_url':'https://lenta.com/product/2'});p,_=select_card(c,self.evidence(),{});self.assertEqual(p['stores'],['Магнит'])
if __name__=='__main__':unittest.main()

class BarcodeAliasTests(unittest.TestCase):
 def test_leading_zero_gtin14_matches_ean13(self):
  from backend.core.retail_selection import barcode_aliases
  self.assertIn('04600653001803',barcode_aliases('4600653001803'))
  self.assertIn('4600653001803',barcode_aliases('04600653001803'))
 def test_aliases_never_remove_nonzero_prefix(self):
  from backend.core.retail_selection import barcode_aliases
  self.assertNotIn('1234567890123',barcode_aliases('91234567890123'))
