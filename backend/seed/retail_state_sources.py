"""Extract product-specific official fields. Navigation, reviews and other products are not evidence."""
import collections
import hashlib
import html
import json
import re
from html.parser import HTMLParser
from urllib.parse import urlsplit

def canonical(u):
 p=urlsplit(u);return (p.hostname or '').removeprefix('www.')+p.path.rstrip('/')
def norm(s):
 # Decimal punctuation is identity-bearing: 1.8% must never equal 18%.
 return ''.join(re.findall(r'\d+(?:[.,]\d+)?|[а-яa-z]+',s.casefold().replace('ё','е'))).replace(',','.')
def clean(s):return ' '.join(html.unescape(re.sub('<[^>]*>',' ',s)).split())

class ProductHTML(HTMLParser):
 VOID={'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
 def __init__(self):super().__init__(convert_charrefs=True);self.stack=[];self.active=[];self.fields=[];self.titles=[]
 def handle_starttag(self,tag,attrs):
  attrs=dict(attrs);classes=set(attrs.get('class','').split());label=None
  if tag=='h1':label='title'
  if 'js-product-text-cut' in classes and 'VV23_DetailProdPageInfoDescItem__Desc' in classes:label='description'
  if attrs.get('data-param-name'):label=attrs['data-param-name']
  if 'VV23_DetailProdPageInfoDescItem' in classes:label='vkus_section'
  if tag not in self.VOID:self.stack.append(tag)
  if label:self.active.append([len(self.stack),tag,label,[]])
 def handle_startendtag(self,tag,attrs):
  self.handle_starttag(tag,attrs)
  if tag not in self.VOID:self.handle_endtag(tag)
 def handle_endtag(self,tag):
  if tag in self.VOID:return
  if tag not in self.stack:return
  depth=len(self.stack)-1-self.stack[::-1].index(tag)
  for item in self.active[:]:
   if item[0]>depth:
    text=' '.join(' '.join(item[3]).split())
    if item[2]=='title':self.titles.append(text)
    else:self.fields.append((item[2],text))
    self.active.remove(item)
  del self.stack[depth:]
 def handle_data(self,data):
  if not data.strip() or any(t in ('script','style') for t in self.stack[-2:]):return
  for item in self.active:item[3].append(data.strip())

def parse_html(raw,url):
 text=raw.decode('utf-8',errors='replace');host=urlsplit(url).hostname or '';parser=ProductHTML();parser.feed(text)
 fields=collections.defaultdict(list)
 if 'lavka.yandex.ru' in host:
  m=re.search(r'<script[^>]*id="storedehydratedstate-data"[^>]*>(.*?)</script>',text,re.S)
  if m:
   try:
    entities=json.loads(m[1]).get('products',{}).get('regular',[]);slug=urlsplit(url).path.split('/good/')[-1].rstrip('/')
    entities=[e for e in entities if e.get('deepLink')==slug]
    if len(entities)==1:
     e=entities[0];title=clean(e.get('longTitle') or e.get('title') or '');amount=clean(e.get('amount') or '')
     if amount and norm(amount) not in norm(title):title+=', '+amount
     parser.titles=[title]
     def walk(obj,path=''):
      if isinstance(obj,dict):
       for k,v in obj.items():walk(v,path+'/'+k)
      elif isinstance(obj,list):
       for v in obj:walk(v,path)
      elif isinstance(obj,str) and re.search(r'description|storage|temperature|cooking|instruction',path,re.I):
       key='storage' if re.search(r'storage|temperature',path,re.I) else 'instructions' if re.search(r'cooking|instruction',path,re.I) else 'description'
       fields[key].append(clean(obj))
     walk(e.get('options',{}))
   except (ValueError,TypeError):pass
 for label,value in parser.fields:
  key=None
  if label=='description':key='description'
  elif re.search(r'условия хранения|температур',label+' '+value[:90],re.I):key='storage'
  elif re.search(r'как приготовить|способ приготовления',label+' '+value[:70],re.I):key='instructions'
  elif re.search(r'описание\b|о товаре',label+' '+value[:30],re.I):key='description'
  if key:fields[key].append(value)
 return {'title':parser.titles[0] if parser.titles else '',**{k:' '.join(dict.fromkeys(v)) for k,v in fields.items()}}

def parse_indexed(section, header_title=''):
 lines=re.sub(r'^L\d+: ?','',section,flags=re.M)
 titles=re.findall(r'^# (.+)',lines,re.M)
 base_title=re.split(r'\s+-\s+купить|:\s*купить|\s+купить\b',header_title,flags=re.I)[0].strip()
 full_title=re.search(r'(?im)^Полное название товара[ \t]+([^\n]+)',lines)
 if full_title:base_title=full_title[1].strip()
 title=base_title
 for match in re.finditer(r'^# (.+)',lines,re.M):
  candidate=match[1].strip()
  if norm(candidate)==norm(base_title) or (len(norm(candidate))>10 and (norm(candidate) in norm(base_title) or norm(base_title) in norm(candidate))):
   title=candidate
  else:
   lines=lines[:match.start()];break
 if not title:return None
 fields={}
 for key,pattern in [('storage',r'(?:Условия хранения|Хранение)'),('description',r'Описание'),('instructions',r'(?:Как приготовить|Способ приготовления)')]:
  chunks=re.findall(r'(?im)^#{0,4}\s*'+pattern+r'[^\n]*\n(.*?)(?=\n#{1,4}\s|\Z)',lines,re.S)
  if chunks:fields[key]=' '.join(chunks)
 # Retailers also show labelled characteristics without Markdown headings.
 inline_storage=re.search(r'(?im)^Условия хранения[ \t]+([^\n]+)',lines)
 if inline_storage:fields['storage']=inline_storage[1]
 if 'storage' not in fields:
  m=re.search(r'(?im)^Условия хранения\s*\n(.*?)(?=\n(?:Вид упаковки|Страна|Артикул|Срок хранения|Отзывы)\b|\Z)',lines,re.S)
  if m:fields['storage']=m[1]
 return {'title':title,**fields}


def indexed_documents(value):
    # Rewritten/redirected tool documents still start a NEW document. Include all hosts
    # when splitting, then let the caller match the original catalogue URL.
    headers=list(re.finditer(r'(?m)^([^\n\[]{1,900}?)\((https://[^ )\n;]+)(?:[ \t]+;[^\n]*)?\)\s*$',value))
    for pos, match in enumerate(headers):
        section=value[match.start():headers[pos+1].start() if pos+1<len(headers) else len(value)]
        fact=parse_indexed(section, match[1])
        if fact:
            yield match[2], {**fact, 'sha256':hashlib.sha256(section.encode()).hexdigest()}
