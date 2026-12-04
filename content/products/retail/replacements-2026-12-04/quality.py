import html,re
F=('kcal','protein_g','fat_g','carbs_g','sugar_g','salt_g','fiber_g')
def name_norm(name):return ' '.join(re.findall('[а-яa-z0-9]+',html.unescape(name).lower().replace('ё','е')))
def family(name):
 s=html.unescape(name).lower().replace('ё','е').split(' — ')[0]
 s=re.split(r'\s*\.\.\.',s)[0]
 s=s.replace('7days','7 days').replace('мини-круассан','круассан мини')
 for a,b in [('prasident','president'),('präsident','president'),('президент','president'),('milargo','milagro'),('tibio/tchibo','tchibo'),('нескафе','nescafe'),('жокей','jockey'),('рихард','richard'),('nordpilgrim','nord pilgrim'),('nord piligrim','nord pilgrim')]:s=s.replace(a,b)
 s=re.sub(r'\d+(?:[.,]\d+)?\s*(?:kg|ml|g|l|кг|грамм[а-я]*|гр|г|мл|л|шт|пак)(?![а-я])',' ',s)
 s=s.replace('в зернах','зерно').replace('зерновой','зерно').replace('в зерне','зерно')
 for a,b in [('яблочный','яблоко'),('яблочно','яблоко'),('апельсиновый','апельсин'),('персиковый','персик'),('ананасовый','ананас'),('томатный','томат'),('вишневый','вишня'),('грушевый','груша'),('гранатовый','гранат')]:s=s.replace(a,b)
 if re.match(r'^(?:сок|нектар)\b',s):
  for pattern,replacement in [(r'виноград(?:ный|а)?\b','виноград'),(r'гранат(?:овый|а)?\b','гранат'),(r'грейпфрут(?:овый|а)?\b','грейпфрут'),(r'абрикос(?:овый|а|ы)?\b','абрикос'),(r'персик(?:овый|а|и)?\b','персик'),(r'банан(?:овый|а|ы)?\b','банан'),(r'вишн(?:евый|я|и)\b','вишня'),(r'груш(?:евый|а|и)\b','груша'),(r'черносмородиновый\b','черная смородина')]:s=re.sub(pattern,replacement,s)
 drop={'натуральный','натуральная','натуральное','категории','категория','высшей','в','с','и','из','для','на','со','штук','упаковка','упаковке','жареный','жаренный','питьевая','баж','б','ароматом','вкусом','вкуса','бах','восстановленный','осветленный','осветленная','восстановленная','пекарня'}
 if re.match(r'^(?:вода|минеральная вода)',s):
  s=s.replace('сильногазированная','газированная').replace('слабогазированная','газированная')
  drop|={'вода','минеральная','природная','столовая','лечебная','лечебно','питьевая'}
 return tuple(sorted(set(re.findall('[а-яa-z0-9]+',s))-drop))
def source_id(url):
 host=re.search(r'https://([^/]+)',url)[1].removeprefix('www.')
 if host=='magnit.ru':m=re.search(r'/product/(\d+)',url)
 else:m=re.search(r'(\d+)/?(?:\?|$)',url)
 return (host,str(int(m[1]))) if m else (host,url.split('?')[0].rstrip('/'))
def problems(p):
 reasons=[]
 if re.search(r'\d+\s*/\s*\d+\s*г',p['name']):reasons.append('ambiguous_packaging')
 if re.search(r'\bкафе\b',p['name'],re.I):reasons.append('cafe_menu_excluded')
 if p['name']=='Пельмени Мираторг Мясные с нежной телятиной 700г':reasons.append('possible_existing_recipe_revision')
 if p.get('nutrition_basis')!='100 g':reasons.append('unconfirmed_basis')
 if any(p.get(k) is None for k in F[:4]):reasons.append('incomplete_KBJU')
 if not reasons:
  if sum(p[k] for k in F[1:4])>101:reasons.append('macro_mass_conflict')
  e=4*p['protein_g']+9*p['fat_g']+4*p['carbs_g']
  if abs(e-p['kcal'])>max(25,.2*max(e,p['kcal'])):reasons.append('energy_conflict')
 if p.get('collection_group') in ('tea','coffee') and (p.get('kcal') is None or p['kcal']<=50):reasons.append('dry_vs_prepared_ambiguity')
 if p.get('collection_group')=='juice' and all(p.get(k) is not None for k in F[:4]):
  e=4*p['protein_g']+9*p['fat_g']+4*p['carbs_g']
  if abs(e-p['kcal'])>max(3,.1*max(e,p['kcal'])):reasons.append('beverage_energy_conflict')
 if p.get('sugar_g') is not None and p.get('carbs_g') is not None and p['sugar_g']>p['carbs_g']+.2:reasons.append('sugar_conflict')
 return reasons
