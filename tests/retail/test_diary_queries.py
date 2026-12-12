import unittest
from backend.core.search import matching_query,candidate_allowed,variants
class DiaryQueries(unittest.TestCase):
 def test_serving_weight_is_not_package_size(self):
  self.assertTrue(candidate_allowed('банан 150 г','Бананы'))
 def test_explicit_package_size(self):
  self.assertEqual(matching_query('творог упаковка 180 г'),'творог')
  self.assertTrue(candidate_allowed('творог упаковка 180 г','Творог 2% 180г'))
  self.assertFalse(candidate_allowed('творог упаковка 180 г','Творог 5% 200г'))
 def test_fresh_fruit_descriptor(self):
  self.assertEqual(matching_query('банан свежий 150 г'),'банан')
  self.assertFalse(candidate_allowed('клубника свежая','Клубника свежемороженая'))
 def test_dry_state_does_not_require_dry_word_on_pack(self):
  self.assertEqual(matching_query('макароны макфа спагетти сухие'),'макароны макфа спагетти')
  self.assertFalse(candidate_allowed('рис сухой','Рис отварной со сливочным маслом'))
 def test_explicit_water_carbonation(self):
  self.assertEqual(matching_query('вода без газа 200 мл'),'вода негазированная')
 def test_snowball_drink_descriptor(self):
  self.assertEqual(matching_query('снежок напиток'),'снежок')
  self.assertFalse(candidate_allowed('снежок напиток','Творог Снежок 5%'))
 def test_canning_descriptor_keeps_preservation_medium(self):
  self.assertEqual(matching_query('тунец консервированный в собственном соку'),'тунец в собственном соку')
  self.assertEqual(matching_query('ананасы консервированные в сиропе'),'ананасы в сиропе')
  self.assertIn('консервированный',matching_query('тунец консервированный без масла'))
 def test_similar_food_names_are_not_synonyms(self):
  self.assertNotIn('яблоко',variants('булочка'))
  self.assertNotIn('гречка',variants('ячневая'))
  self.assertFalse(candidate_allowed('картофель печеный','Йогурт с печеным яблоком'))
  self.assertFalse(candidate_allowed('котлеты куриные замороженные','Фарш куриный котлетный замороженный'))
 def test_different_food_or_preparation_is_not_a_match(self):
  self.assertFalse(candidate_allowed('моцарелла','Сосиски с сыром Моцарелла'))
  self.assertFalse(candidate_allowed('курица копченая грудка','Филе куриной грудки с копченой паприкой'))
  self.assertFalse(candidate_allowed('малина замороженная','Малина в шоколаде замороженная'))
 def test_prepared_tea_is_not_dry_leaves(self):
  self.assertEqual(matching_query('чай черный без сахара готовый'),'чай черный')
  self.assertTrue(candidate_allowed('чай черный готовый','Чай черный горячий'))
  self.assertFalse(candidate_allowed('чай черный готовый','Чай черный листовой 100г'))
  self.assertIn('отварные',variants('вареные'))
 def test_explicit_label_translations_and_frozen_forms(self):
  self.assertEqual(matching_query('напиток alpro миндальный без сахара'),'напиток alpro миндальный no sugars')
  self.assertEqual(matching_query('гранола matti'),'мюсли matti')
  self.assertIn('свежезамороженная',variants('замороженная'))
  self.assertIn('быстрозамороженный',variants('замороженный'))
  self.assertEqual(matching_query('торт медовик готовый'),'торт медовик')
 def test_aliases_accept_russian_declensions(self):
  self.assertIn('помидор',variants('томатами'))
  self.assertIn('цыпленка',variants('куриное'))
  self.assertIn('говядина',variants('говяжья'))
  self.assertEqual(matching_query('салат готовый цезарь с курицей'),'салат цезарь с курицей')
 def test_aliases(self):
  for a,b in [('хайнц','heinz'),('киккоман','kikkoman'),('милка','milka'),('эпика','epica')]:
   self.assertIn(b,variants(a))
if __name__=='__main__':unittest.main()
