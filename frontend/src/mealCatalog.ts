import basics from '../../content/products/basics_ru.json'
import staples from '../../content/products/products.json'

const products = [...basics, ...staples]
const names: Record<string, [string, string[]]> = {
 oats: ['Хлопья овсяные Геркулес', ['oats', 'gluten']], apple: ['Яблоко', ['apple']], banana: ['Банан', ['banana']],
 curd: ['Творог 2%', ['dairy']], egg: ['Яйцо куриное С0', ['egg']], potato: ['Картофель отварной в мундире', ['potato']],
 tomato: ['Помидор', ['tomato']], oil: ['Масло оливковое', []], chicken: ['Куриное филе отварное', ['chicken', 'poultry', 'meat']],
 rice: ['Рис басмати', ['rice']], fish: ['Минтай запечённый', ['fish']], cod: ['Треска запечённая', ['fish']],
 buckwheat: ['Гречка', ['buckwheat']], peanut: ['Арахис', ['nuts', 'legumes']], carrot: ['Морковь варёная', ['carrot']], orange: ['Апельсин', ['citrus']],
 cucumber: ['Огурец', ['cucumber']], turkey: ['Индейка запечённая', ['turkey', 'poultry', 'meat']], broccoli: ['Капуста брокколи на пару', ['broccoli']],
 semolina: ['Манка', ['wheat', 'gluten']], butter: ['Масло сливочное 82.5%', ['dairy', 'butter']],
 milk: ['Молоко 2.5%', ['dairy']], yogurt: ['Греческий йогурт 2%', ['dairy']],
 sourCream: ['Сметана 10%', ['dairy']], cheese: ['Сыр Голландский', ['dairy']],
 flour: ['Мука пшеничная', ['gluten', 'wheat']], bread: ['Хлеб пшеничный (ломтик)', ['gluten', 'wheat']],
 pasta: ['Макароны т/с', ['gluten', 'wheat']], millet: ['Пшено', ['millet']],
 pumpkin: ['Тыква', ['pumpkin']], raisins: ['Изюм', ['grape']], berries: ['Смородина чёрная', ['berries', 'currant']],
 onion: ['Лук репчатый', ['onion']], rawCarrot: ['Морковь', ['carrot']], rawPotato: ['Картофель', ['potato']],
 chili: ['Перец чили', ['pepper']], pepper: ['Перец болгарский жёлтый', ['pepper']], cabbage: ['Капуста белокочанная', ['cabbage']],
 tomatoPaste: ['Томатная паста', ['tomato']], lemon: ['Лимон', ['citrus']], dill: ['Укроп', ['dill']],
 chickpeas: ['Нут варёный', ['legumes', 'chickpeas']], beans: ['Фасоль красная консервированная', ['legumes', 'greenBeans']],
 lentils: ['Чечевица красная', ['legumes', 'lentils']], greenLentils: ['Чечевица зелёная (сухая)', ['legumes', 'lentils']],
 peas: ['Горох сухой', ['legumes', 'peas']], sesame: ['Кунжут', ['sesame']], garlic: ['Чеснок', ['garlic']],
 rawChicken: ['Куриная грудка', ['chicken', 'poultry', 'meat']], beef: ['Говядина постная', ['beef', 'meat']],
 mince: ['Говяжий фарш 15% жира', ['beef', 'meat']], tuna: ['Тунец в с/с', ['fish', 'tuna']],
 pollock: ['Минтай', ['fish']], oatMilk: ['Молоко овсяное', ['oats', 'gluten']],
 walnut: ['Грецкий орех', ['nuts', 'walnut']], kefir: ['Кефир 2.5%', ['dairy']], honey: ['Мёд натуральный', ['honey']],
 hummus: ['Хумус', ['legumes', 'chickpeas', 'sesame']], crispbread: ['Хлебцы ржаные', ['rye', 'gluten']],
 peanutPaste: ['Арахисовая паста', ['nuts', 'legumes']], tofu: ['Тофу', ['soy', 'legumes']],
 lavash: ['Лаваш', ['gluten', 'wheat']], edamame: ['Эдамаме', ['soy', 'legumes']], soyMilk: ['Молоко соевое', ['soy']],
 feta: ['Сыр Фета', ['dairy']], rawCod: ['Треска', ['fish']], rawTurkey: ['Индейка филе', ['turkey', 'poultry', 'meat']],
 rawBroccoli: ['Брокколи', ['broccoli']], soyProtein: ['Протеин соевый', ['soy', 'proteinPowder']], mung: ['Маш', ['legumes']], liver: ['Куриная печень', ['chicken', 'poultry', 'meat', 'liver']],
 // ready high-protein snacks; «proteinSnack»: preferred when the user asks for protein snacks
 proteinBar: ['Протеиновый батончик без сахара', ['dairy', 'proteinSnack']], proteinPudding: ['Пудинг протеиновый', ['dairy', 'proteinSnack']],
 proteinYogurt: ['Йогурт высокобелковый', ['dairy', 'proteinSnack']],
 irbitYogurt: ['Йогурт Ирбитский с коллагеном 2,5%', ['dairy', 'proteinSnack']], proteinCurd: ['Продукт творожный высокобелковый 0%', ['dairy', 'proteinSnack']],
 skyr: ['Скир исландский 1,5%', ['dairy', 'proteinSnack']], proteinDrink: ['Напиток кисломолочный высокобелковый', ['dairy', 'proteinSnack']],
 // high-protein cooking; whey isn't «proteinPowder» (that one is kept for vegans), it's an ordinary dairy product here
 whey: ['Протеин сывороточный', ['dairy', 'whey']], eggWhite: ['Белок яичный', ['egg']],
 salmon: ['Горбуша', ['fish']], shrimp: ['Креветки', ['shellfish']], squid: ['Кальмар', ['shellfish', 'squid']],
 bulgur: ['Булгур', ['wheat', 'gluten', 'bulgur']], turkeyMince: ['Индейка, фарш', ['turkey', 'poultry', 'meat']],
 mozzarella: ['Сыр Моцарелла', ['dairy']], ricotta: ['Сыр Рикотта', ['dairy']], adygei: ['Сыр Адыгейский', ['dairy']],
 curd5: ['Творог 5%', ['dairy', 'curd']], grainCurd: ['Творог зернёный', ['dairy', 'curd']], hamChicken: ['Ветчина куриная', ['chicken', 'poultry', 'meat']],
 chickenThigh: ['Куриное бедро без кожи', ['chicken', 'poultry', 'meat']], beefLiver: ['Говяжья печень', ['beef', 'meat', 'liver']],
 mackerel: ['Скумбрия', ['fish']], quinoa: ['Киноа', ['quinoa']], mushrooms: ['Шампиньоны', ['mushroom']],
 whiteBeans: ['Фасоль белая (сухая)', ['legumes', 'greenBeans']], tortilla: ['Тортилья пшеничная', ['gluten', 'wheat']],
 cocoa: ['Какао-порошок', ['cocoa']], spinach: ['Шпинат', ['spinach']], wholeBread: ['Хлеб цельнозерновой', ['gluten', 'wheat']],
}
/** What a pack costs and weighs (grams; drained weight for tins), from magnit.ru in November 2026: the regular price
 * without promotions, an ordinary brand. soyProtein and edamame aren't sold there (ozon / VkusVill). Ingredients weighed
 * cooked have no price of their own: they are bought raw (BUY). Check again every few months. */
export const PRICES_AS_OF = '2026-11-26' // magnit.ru, the day the prices were taken
const PRICES: Record<string, [number, number]> = {
 // groceries
 proteinBar: [60, 140], proteinPudding: [200, 155], proteinYogurt: [250, 130], // Bombbar, Hyper, Neo High Protein
 proteinCurd: [250, 200], // Exponenta, without the promotion
 // not at «Магнит»: Ирбитский from Yandex Lavka (regular price), skyr and the High-Pro drink from VkusVill
 irbitYogurt: [500, 149], skyr: [150, 92], proteinDrink: [250, 222],
 // shortcut: estimated regular prices (December 2026), not read off magnit.ru like the rest; check them on the next price pass
 whey: [900, 2200], eggWhite: [500, 250], salmon: [1000, 650], shrimp: [500, 750], squid: [500, 420], bulgur: [450, 120],
 turkeyMince: [400, 300], cocoa: [100, 110], spinach: [150, 140], wholeBread: [300, 95],
 mozzarella: [125, 120], ricotta: [250, 190], adygei: [300, 260], curd5: [300, 180], grainCurd: [350, 190], hamChicken: [300, 190],
 chickenThigh: [800, 420], beefLiver: [600, 330], mackerel: [600, 400], quinoa: [350, 230], mushrooms: [400, 170],
 whiteBeans: [450, 160], tortilla: [250, 140],
 oats: [500, 100], buckwheat: [900, 120], rice: [450, 170], millet: [900, 130], semolina: [800, 40], pasta: [450, 70],
 flour: [1000, 80], lentils: [450, 133], greenLentils: [400, 135], peas: [800, 32], mung: [450, 130], sesame: [150, 116],
 oil: [745, 220], tomatoPaste: [270, 110], chickpeas: [240, 70], beans: [240, 110], tuna: [135, 300], honey: [500, 300],
 peanutPaste: [340, 320], peanut: [150, 100], walnut: [200, 280], raisins: [200, 160],
 // bread
 bread: [350, 80], lavash: [300, 77], crispbread: [170, 114],
 // dairy and eggs
 milk: [930, 95], kefir: [930, 90], curd: [300, 170], sourCream: [300, 72], yogurt: [235, 95], butter: [180, 190],
 cheese: [190, 260], feta: [200, 170], egg: [550, 130],
 // meat and fish, raw
 rawChicken: [1000, 580], liver: [490, 210], rawTurkey: [500, 380], beef: [1000, 1400], mince: [400, 270], pollock: [400, 400], rawCod: [750, 1250],
 // vegetables, fruit, herbs (loose ones per kilo)
 rawPotato: [2000, 100], rawCarrot: [1000, 70], onion: [1000, 50], cabbage: [1000, 66], tomato: [1000, 240], cucumber: [500, 100],
 pepper: [1000, 370], pumpkin: [1000, 120], garlic: [100, 80], chili: [100, 130], dill: [50, 70], rawBroccoli: [400, 210],
 apple: [1000, 74], banana: [1000, 200], orange: [1000, 190], lemon: [400, 100], berries: [300, 330],
 // plant-based
 tofu: [250, 140], hummus: [200, 150], oatMilk: [1000, 150], soyMilk: [1000, 170], edamame: [300, 290], soyProtein: [900, 1500],
}
/** Other chains (regular prices): what the plan is costed by when the user picks the shop. A product
 * missing here costs as at «Магнит». Auchan's from its product pages as search engines show them, VkusVill's from its site. */
export type Shop = 'magnit' | 'auchan' | 'vkusvill'
export const SHOPS: Record<Shop, string> = { magnit: 'Магнит', auchan: 'Ашан', vkusvill: 'ВкусВилл' }
/** Where the list can look a product up: a whole cart can't be filled from outside, so each item links to the site's
 * search. Magnit, VkusVill and Lavka checked in a browser; Auchan and Ozon block automated visits, so their addresses
 * aren't confirmed (shortcut: fix one if its link lands on a wrong page). */
export const SEARCH_SITES = {
  magnit: ['Магнит', 'https://magnit.ru/search?term='], auchan: ['Ашан', 'https://www.auchan.ru/search/?text='],
  vkusvill: ['ВкусВилл', 'https://vkusvill.ru/search/?type=products&q='], lavka: ['Яндекс Лавка', 'https://lavka.yandex.ru/search?text='],
  ozon: ['Ozon fresh', 'https://www.ozon.ru/search/?text='],
} as const
export type SearchSite = keyof typeof SEARCH_SITES
export const shopSearch = (site: SearchSite, product: string) => SEARCH_SITES[site][1] + encodeURIComponent(product)
export const SHOP_PRICES_AS_OF = '2026-11-27' // auchan.ru, vkusvill.ru
/** When a shop's prices were taken, and whether they're old enough (2+ months) that the plan's sum may be low. */
export function pricesAge(shop: Shop = 'magnit', now = new Date()): { date: string; stale: boolean } {
  const at = new Date(`${shop === 'magnit' ? PRICES_AS_OF : SHOP_PRICES_AS_OF}T12:00`)
  return { date: at.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }), stale: now.getTime() - at.getTime() > 60 * 864e5 }
}
const SHOP_PRICES: Record<Exclude<Shop, 'magnit'>, Record<string, [number, number]>> = {
 auchan: {
  chickpeas: [400, 146], beans: [400, 77], lentils: [450, 102], greenLentils: [500, 60], peas: [900, 62], hummus: [200, 125], tofu: [250, 112],
  mung: [450, 126], oats: [500, 51], rice: [500, 90], buckwheat: [900, 105], semolina: [800, 52], pasta: [450, 61], millet: [900, 99],
  oil: [920, 110], curd: [200, 109], butter: [180, 139], milk: [950, 85], yogurt: [300, 60], sourCream: [300, 72], kefir: [300, 29],
  cheese: [200, 148], rawTurkey: [1000, 469], beef: [800, 550], mince: [400, 221], liver: [675, 157], soyMilk: [1000, 118],
  rawPotato: [2500, 160], rawCarrot: [1000, 60], cucumber: [1000, 139], rawBroccoli: [400, 92], onion: [2000, 100], egg: [550, 74],
  pollock: [1000, 331], apple: [1000, 69], bread: [400, 30],
 },
 vkusvill: {
  proteinBar: [60, 178], proteinPudding: [200, 173],
  chickpeas: [375, 185], beans: [400, 116], lentils: [450, 140], greenLentils: [450, 165], peas: [500, 78], tofu: [250, 172], mung: [400, 200],
  oats: [400, 54], rice: [500, 210], buckwheat: [900, 93], millet: [500, 48], oil: [920, 216], butter: [200, 265], milk: [900, 100],
  yogurt: [250, 118], sourCream: [200, 94], cheese: [200, 252], kefir: [900, 115], feta: [200, 257], rawChicken: [1000, 676],
  rawTurkey: [1000, 928], beef: [400, 488], mince: [360, 383], liver: [500, 292], oatMilk: [1000, 155], rawPotato: [1000, 54],
  tomato: [1000, 295], rawCarrot: [1000, 62], cucumber: [1000, 235], rawBroccoli: [400, 235], pumpkin: [1000, 98], onion: [1000, 62],
  pepper: [1000, 390], cabbage: [1000, 58], dill: [50, 85], garlic: [100, 120], peanut: [300, 157], walnut: [300, 458],
  peanutPaste: [340, 378], pollock: [400, 495], rawCod: [400, 625], tuna: [140, 215], honey: [500, 418], tomatoPaste: [140, 66],
  raisins: [150, 148], apple: [1000, 180], banana: [1000, 168], orange: [1000, 194], lemon: [1000, 240], flour: [1000, 96],
  bread: [400, 99], lavash: [150, 74], egg: [650, 155],
 },
}
/** A pack of the product at the shop: [grams, rubles]. */
export function packOf(id: string, shop: Shop = 'magnit'): [number, number] {
 return (shop !== 'magnit' && SHOP_PRICES[shop][id]) || [INGREDIENTS[id].packGrams, INGREDIENTS[id].packRub]
}
/** How many of a shop's products have its own price, of all bought: shown so a «Ашан» total isn't read as exact. */
export const shopCoverage = (shop: Exclude<Shop, 'magnit'>) => Object.keys(SHOP_PRICES[shop]).length / Object.keys(PRICES).length
/** Recipes weigh some things cooked («куриное филе отварное»); the shop sells them raw: what to buy and how many grams
 * of it make a gram of the cooked one. */
export const BUY: Record<string, [string, number]> = {
 chicken: ['rawChicken', 1.33], potato: ['rawPotato', 1.05], fish: ['pollock', 1.25], cod: ['rawCod', 1.25],
 turkey: ['rawTurkey', 1.35], carrot: ['rawCarrot', 1.05], broccoli: ['rawBroccoli', 1],
}
/** The name on the shopping list where the catalog's one describes a portion or a state. */
export const SHOP_NAME: Record<string, string> = {
 bread: 'Батон или хлеб пшеничный', chickpeas: 'Нут консервированный', oil: 'Масло растительное', beans: 'Фасоль красная консервированная', tuna: 'Тунец консервированный', egg: 'Яйца', rawCarrot: 'Морковь', rawPotato: 'Картофель',
 oats: 'Овсяные хлопья', pollock: 'Минтай (филе)', rawCod: 'Треска (филе)', rawTurkey: 'Индейка (филе)', rawChicken: 'Куриная грудка',
 rawBroccoli: 'Брокколи', liver: 'Печень куриная', whey: 'Сывороточный протеин (без вкуса или ванильный)', eggWhite: 'Яичный белок пастеризованный (или белки от яиц)', salmon: 'Горбуша (филе)', shrimp: 'Креветки очищенные', squid: 'Кальмар (тушка)', turkeyMince: 'Фарш из индейки', whiteBeans: 'Фасоль белая сухая', chickenThigh: 'Куриное бедро (филе)', mackerel: 'Скумбрия свежемороженая', pepper: 'Перец болгарский', berries: 'Смородина или другие ягоды (можно замороженные)',
}
/** Bought by the piece: the list says «12 шт», not «660 г». */
export const PIECES: Record<string, number> = { egg: 55, banana: 120, apple: 180, orange: 150, lemon: 100, pepper: 150, proteinBar: 60, proteinPudding: 200, proteinYogurt: 250,
 irbitYogurt: 500, proteinCurd: 250, skyr: 150, proteinDrink: 250 }
export function toBuy(productId: string, grams: number): [string, number] {
 const [id, k] = BUY[productId] ?? [productId, 1]
 return [id, grams * k]
}
export const INGREDIENTS = Object.fromEntries(Object.entries(names).map(([id, [name, tags]]) => {
 const item = products.find(product => product.name === name)
 if (!item) throw new Error(`Нет данных КБЖУ: ${name}`)
 const [packGrams, packRub] = PRICES[id] ?? [100, 0]
 return [id, { ...item, tags, packGrams, packRub }]
}))
const recipe = (id: string, name: string, meal: 'breakfast' | 'lunch' | 'dinner' | 'main' | 'snack', items: [string, number][], instructions: string) => ({ id, name, meal, ingredients: items.map(([product, grams]) => ({ product, grams })), instructions })
/** About how long a dish takes, hands and stove together, minutes. */
const MINUTES: Record<string, number> = {
 syrniki: 30, shakshuka: 25, 'millet-pumpkin': 35, 'curd-casserole': 50, 'apple-pancakes': 25, 'cheese-omelette': 15, 'hummus-toast': 15,
 'banana-oat-pancakes': 20, 'chicken-pilaf': 60, 'navy-pasta': 30, 'stuffed-peppers': 60, 'beef-goulash': 90, 'lentil-soup': 35,
 'bean-chili': 35, 'chickpea-curry': 30, 'pea-soup': 70, 'lentil-pasta': 35, mujadara: 45, 'potato-mince-bake': 60,
 'chicken-noodle-soup': 45, 'fish-chowder': 40, 'tuna-pasta': 20, 'lazy-cabbage-rolls': 60, 'chicken-stroganoff': 40,
 'oats-apple': 10, 'curd-banana': 5, 'eggs-potato': 25, 'chicken-rice': 25, 'fish-rice': 25, 'turkey-potato': 30,
 'chicken-broccoli': 30, 'fish-potato': 30, 'turkey-rice': 25, 'cod-broccoli': 25, 'oats-banana-peanut': 10, 'chicken-buckwheat': 25,
 'buckwheat-apple-peanut': 20, 'oats-apple-peanut': 10, 'curd-apple-peanut': 5, 'egg-buckwheat-tomato': 20,
 'buckwheat-vegetables-peanut': 25, 'chicken-potato-salad': 30, 'cod-potato-carrot': 30, 'curd-potato-tomato': 30, 'egg-broccoli': 30,
 'egg-potato-cucumber': 30, 'egg-rice': 25, 'fish-buckwheat': 25, 'rice-broccoli-peanut': 25, 'turkey-buckwheat': 25,
 'tofu-buckwheat': 25, 'tofu-rice': 25, 'yogurt-berries': 3, 'kefir-banana': 3, 'cheese-sandwich': 5, 'apple-peanut': 2,
 'hummus-crispbread': 3, 'curd-honey': 3, 'peanut-crispbread': 3, 'eggs-cucumber': 12, 'tofu-scramble': 15, 'chickpea-salad': 10,
 'lavash-tofu': 15, 'lentil-tofu': 30, edamame: 8, 'soy-banana': 3, 'curd-omelette': 15, 'yogurt-oats': 10, 'feta-chickpea-salad': 10,
 'soy-protein-shake': 3, 'oats-soy-protein': 10, 'mung-tofu': 35, 'liver-buckwheat': 30, 'lentil-egg': 25, 'chicken-lentils': 40,
 'protein-bar-apple': 2, 'protein-pudding-berries': 2, 'protein-yogurt-walnut': 2, 'protein-bar-kefir': 1, 'protein-yogurt-oats': 10,
 'curd-protein-pudding': 3, 'irbit-yogurt-banana': 2, 'irbit-overnight-oats': 5, 'protein-curd-berries': 2, 'protein-curd-crispbread': 5,
 'skyr-honey-walnut': 2, 'skyr-oats-apple': 8, 'protein-drink-banana': 1,
 'protein-pancakes': 20, 'egg-white-omelette': 15, 'protein-syrniki': 25, 'protein-porridge': 10, 'curd-frittata': 30,
 'turkey-cutlets': 40, 'salmon-bulgur': 30, 'shrimp-pasta': 20, 'squid-rice': 30, 'beef-beans': 60, 'chicken-shawarma': 15, 'tuna-egg-salad': 15,
 'protein-cocoa-cream': 3, 'tuna-sandwich': 5, 'protein-nice-cream': 5, 'mug-curd-cake': 5, 'eggs-hummus': 12, 'protein-peanut-shake': 3,
 'grain-curd-toast': 5, 'ricotta-pancakes': 25, 'egg-tortilla-wrap': 12, 'quinoa-yogurt-bowl': 20, 'ham-omelette': 12, 'curd-oats-casserole': 45,
 'mushroom-omelette': 15, 'protein-oat-muffins': 30, 'egg-mozzarella-toast': 12, 'adygei-crispbread': 12,
 'chicken-quinoa-salad': 25, 'thigh-rice-broccoli': 35, 'mackerel-potato': 45, 'beef-liver-mash': 35, 'turkey-white-beans': 90,
 'chicken-mushroom-buckwheat': 30, 'beef-bulgur': 50, 'tuna-rice-bowl': 25, 'chicken-quesadilla': 15, 'cod-curd-crust': 35,
 'turkey-meatball-soup': 45, 'shrimp-fried-rice': 25, 'squid-egg-salad': 20, 'beef-meatballs-pasta': 40,
 'grain-curd-berries': 2, 'ricotta-protein-berries': 3, 'mozzarella-tomato': 5, 'ham-lavash-roll': 5, 'kefir-protein-shake': 3,
 'curd-banana-cocoa': 3, 'egg-white-muffins': 25, 'tuna-egg-crispbread': 15, 'turkey-pasta': 30, 'chicken-cabbage': 45, 'cod-rice-pepper': 30, 'beef-buckwheat': 80, 'egg-lavash-roll': 15,
}
const RECIPE_LIST = [
 recipe('syrniki', 'Сырники со смородиной и йогуртом', 'breakfast',
   [['curd', 180], ['egg', 25], ['flour', 35], ['oil', 6], ['berries', 45], ['yogurt', 50]],
   '1. Разомни сухой творог, вмешай взбитое яйцо и большую часть муки. Оставь немного муки для обваливания. 2. Сформируй небольшие шайбы и слегка припудри мукой. Обжарь на масле с обеих сторон, затем подержи под крышкой на слабом огне до готовности. 3. Разомни смородину вилкой и подай с сырниками и йогуртом.'),
 recipe('shakshuka', 'Шакшука с тостом', 'breakfast',
   [['egg', 110], ['tomato', 180], ['pepper', 70], ['onion', 35], ['tomatoPaste', 12], ['oil', 8], ['bread', 65]],
   '1. Мелко нарежь лук и сладкий перец. Томи на масле до мягкости. 2. Добавь нарезанные помидоры и томатную пасту. Готовь до густого соуса, при необходимости плесни воды. 3. Сделай в соусе углубления, выпусти в них яйца и накрой крышкой. Когда белок и желток схватятся, подай с подсушенным хлебом.'),
 recipe('millet-pumpkin', 'Пшённая каша на молоке с тыквой', 'breakfast',
   [['millet', 65], ['pumpkin', 150], ['milk', 230], ['butter', 8]],
   '1. Хорошо промой сухое пшено. Нарежь очищенную тыкву мелкими кубиками. 2. Залей тыкву водой вровень с кусочками и потуши до мягкости. Всыпь пшено, влей молоко и доведи до слабого кипения. 3. Вари под крышкой около 20 минут, периодически помешивая. Добавь масло и дай каше настояться.'),
 recipe('curd-casserole', 'Творожная запеканка с изюмом', 'breakfast',
   [['curd', 180], ['egg', 50], ['semolina', 25], ['milk', 50], ['raisins', 20], ['sourCream', 35]],
   '1. Залей манку молоком на 10 минут. Промой изюм и обсуши. 2. Разотри творог с яйцом, вмешай набухшую манку и изюм. Выложи слоем около 3 см в форму с пергаментом. 3. Запекай при 180 °C около 30 минут, пока середина не схватится. Немного остуди перед нарезкой и подай со сметаной.'),
 recipe('apple-pancakes', 'Яблочные оладьи с йогуртом', 'breakfast',
   [['apple', 120], ['egg', 50], ['flour', 55], ['yogurt', 90], ['oil', 7]],
   '1. Крупно натри яблоко без сердцевины, слегка отожми сок. 2. Смешай яйцо, половину йогурта и муку, добавь яблоко. Тесто должно медленно спадать с ложки. 3. Выкладывай небольшие оладьи на смазанную маслом сковороду. Пеки на умеренном огне до золотистой корочки и пропечённой середины. Подай с оставшимся йогуртом.'),
 recipe('cheese-omelette', 'Омлет с сыром, помидором и тостом', 'breakfast',
   [['egg', 100], ['milk', 40], ['cheese', 30], ['butter', 5], ['tomato', 90], ['bread', 60]],
   '1. Натри сыр. Слегка взбей яйца с молоком и вылей на сковороду с растопленным маслом. 2. Готовь на слабом огне под крышкой. Когда верх схватится, посыпь сыром и сложи омлет пополам. 3. Нарежь помидор, подсуши хлеб и подай рядом.'),
 recipe('hummus-toast', 'Тосты с домашним хумусом и огурцом', 'breakfast',
   [['chickpeas', 115], ['sesame', 12], ['lemon', 12], ['oil', 6], ['bread', 65], ['cucumber', 80]],
   '1. Слегка подсуши кунжут на сухой сковороде, остуди и разотри с маслом. 2. Измельчи варёный нут с кунжутом и соком лимона. Подливай воду по ложке до кремовой текстуры. 3. Подрумянь хлеб, намажь хумусом и положи сверху тонкие кружки огурца.'),
 recipe('banana-oat-pancakes', 'Банановые панкейки на овсяных хлопьях', 'breakfast',
   [['banana', 120], ['oats', 60], ['oatMilk', 75], ['peanut', 15], ['oil', 5]],
   '1. Смели хлопья в муку, разомни две трети банана. Смешай с овсяным напитком и дай тесту постоять 10 минут. 2. Смажь сковороду маслом. Выпекай небольшие панкейки на среднем огне, переворачивая, когда низ схватится. 3. Подай с оставшимися ломтиками банана и дроблёным арахисом.'),
 recipe('chicken-pilaf', 'Домашний плов с курицей', 'main',
   [['rawChicken', 150], ['rice', 80], ['rawCarrot', 70], ['onion', 45], ['garlic', 4], ['oil', 12]],
   '1. Промой сухой рис. Нарежь курицу кусочками, морковь соломкой, лук полукольцами. 2. В глубокой сковороде разогрей масло, подрумянь курицу с луком. Добавь морковь, затем чеснок. 3. Разровняй рис поверх курицы, влей горячую воду на сантиметр выше крупы. Томи под крышкой до готовности риса и курицы. Оставь на 10 минут и перемешай.'),
 recipe('navy-pasta', 'Макароны по-флотски', 'main',
   [['pasta', 80], ['mince', 120], ['onion', 65], ['oil', 6]],
   '1. Отвари сухие макароны до готовности, немного воды от варки сохрани. 2. На масле доведи мелко нарезанный лук до золотистого цвета. Выложи фарш и разбивай его лопаткой, пока он полностью не прожарится. 3. Всыпь макароны, добавь ложку воды от варки и прогрей вместе, чтобы мясной сок покрыл пасту.'),
 recipe('stuffed-peppers', 'Перцы, фаршированные мясом и рисом', 'main',
   [['pepper', 200], ['mince', 135], ['rice', 55], ['onion', 40], ['tomatoPaste', 25], ['oil', 6]],
   '1. Отвари рис до полуготовности и остуди. У перцев срежь верхушки и удали семена. 2. Лук припусти на масле. Смешай с фаршем и рисом, неплотно наполни перцы. 3. Поставь перцы в тесную кастрюлю. Разведи томатную пасту горячей водой, залей до середины перцев и туши под крышкой около 40 минут до готовности начинки.'),
 recipe('beef-goulash', 'Гуляш из говядины с гречкой', 'main',
   [['beef', 150], ['buckwheat', 75], ['onion', 55], ['tomatoPaste', 18], ['flour', 6], ['oil', 9]],
   '1. Нарежь говядину небольшими кубиками и подрумянь на масле. Добавь нарезанный лук, затем томатную пасту и муку, перемешай. 2. Долей горячую воду почти до верха мяса. Туши под крышкой на малом огне до мягкости, около часа, при необходимости доливая воду. 3. Свари сухую гречку в двойном объёме воды. Подай с гуляшом и подливой.'),

 recipe('lentil-soup', 'Томатный суп-пюре из красной чечевицы с гренками', 'main',
   [['lentils', 85], ['rawCarrot', 60], ['onion', 45], ['tomatoPaste', 20], ['oil', 10], ['bread', 55]],
   '1. Нарежь лук и морковь, прогрей в кастрюле на масле. Добавь томатную пасту и перемешай. 2. Промой сухую чечевицу, всыпь к овощам и влей воду примерно вчетверо больше объёма крупы. Вари 15–20 минут до мягкости. 3. Измельчи блендером, добавь воды до желаемой густоты. Хлеб нарежь и подрумянь на сухой сковороде. Подавай гренки отдельно.'),
 recipe('bean-chili', 'Чили из красной фасоли с рисом', 'main',
   [['beans', 180], ['chili', 2], ['rice', 55], ['pepper', 70], ['tomato', 120], ['tomatoPaste', 15], ['onion', 40], ['oil', 10]],
   '1. Отвари сухой рис. Фасоль промой и отвесь без заливки. 2. Нарежь лук и перец, обжарь на масле. Добавь томатную пасту, нарезанные помидоры и немного воды. Мелко нарежь перец чили и добавь по вкусу. 3. Вмешай фасоль и томи около 15 минут. Разомни ложкой часть фасоли, чтобы загустить соус, и подай с рисом.'),
 recipe('chickpea-curry', 'Карри из нута с томатами и рисом басмати', 'main',
   [['chickpeas', 170], ['rice', 55], ['tomato', 140], ['onion', 50], ['garlic', 4], ['oil', 10]],
   '1. Отвари рис басмати. Мелко нарежь лук и чеснок. 2. На масле размягчи лук, добавь чеснок и щепотку карри по вкусу. Сразу добавь нарезанные помидоры и готовь до густого соуса. 3. Добавь варёный нут и несколько ложек воды, раздави часть горошин. Томи 10 минут и подай с рисом.'),
 recipe('pea-soup', 'Густой гороховый суп с сухариками', 'main',
   [['peas', 80], ['rawPotato', 110], ['rawCarrot', 50], ['onion', 40], ['oil', 9], ['bread', 50]],
   '1. Промой сухой горох и при необходимости замочи по инструкции на упаковке. Залей свежей водой и вари почти до мягкости. 2. Обжарь нарезанные лук и морковь на масле. Добавь их в суп вместе с кубиками картофеля и вари ещё около 15 минут. 3. Слегка разомни горох прямо в кастрюле. Нарежь хлеб кубиками, подсуши до хруста и положи в тарелку перед подачей.'),
 recipe('lentil-pasta', 'Паста с томатным рагу из чечевицы', 'main',
   [['pasta', 70], ['lentils', 50], ['tomato', 120], ['tomatoPaste', 20], ['onion', 45], ['rawCarrot', 40], ['oil', 10]],
   '1. Мелко нарежь лук и морковь, пассеруй на масле. Добавь томатную пасту и мелко нарезанный помидор. 2. Всыпь промытую красную чечевицу, долей воды, чтобы покрыть её, и готовь до мягкости. При необходимости доливай воду. 3. Отвари макароны и смешай с густым рагу. Если соус слишком густой, добавь немного воды от варки пасты.'),
 recipe('mujadara', 'Муджадара — рис с чечевицей и золотистым луком', 'main',
   [['greenLentils', 65], ['rice', 60], ['onion', 120], ['oil', 13]],
   '1. Промой сухую зелёную чечевицу и отвари до мягкости, сохраняя форму зёрен. Рис свари отдельно. 2. Тонко нарежь лук и медленно обжарь на масле, часто помешивая, до золотисто-коричневого цвета. Оставь часть для подачи. 3. Перемешай рис и чечевицу с луком и оставь под крышкой на 5 минут. Выложи оставшийся лук сверху.'),
 recipe('potato-mince-bake', 'Картофельная запеканка с мясным фаршем', 'main',
   [['rawPotato', 270], ['mince', 115], ['milk', 45], ['butter', 8], ['onion', 55], ['rawCarrot', 40]],
   '1. Очисти и свари картофель, слей воду. Разомни с тёплым молоком и половиной масла. 2. На оставшемся масле припусти мелко нарезанные лук и морковь. Добавь фарш и обжарь до готовности, разбивая комочки. 3. Выложи мясо с овощами в форму, распредели сверху пюре и пройдись по нему вилкой. Запекай при 200 °C около 20 минут до румяной корочки.'),
 recipe('chicken-noodle-soup', 'Куриный суп с лапшой и морковью', 'lunch',
   [['rawChicken', 140], ['pasta', 55], ['rawCarrot', 55], ['onion', 35], ['oil', 6], ['bread', 45]],
   '1. Положи курицу в кастрюлю, залей холодной водой и доведи до слабого кипения. Сними пену и вари до готовности мяса. 2. Достань курицу и раздели на кусочки. Пассеруй лук и нарезанную морковь на масле и переложи в бульон. 3. Добавь тонкие макароны из твёрдой пшеницы, вари по инструкции. Верни курицу, прогрей и подай суп с ломтиком хлеба.'),
 recipe('fish-chowder', 'Рыбный суп с картофелем и укропом', 'lunch',
   [['pollock', 165], ['rawPotato', 185], ['rawCarrot', 45], ['onion', 40], ['dill', 4], ['oil', 8], ['bread', 55]],
   '1. Сними с филе минтая кожу, проверь, нет ли костей, и нарежь кусочками. Вес указан для очищенного филе. 2. Слегка припусти лук и морковь на масле, добавь воду и картофель кубиками. Вари до мягкости картофеля. 3. Опусти рыбу в суп и вари при слабом кипении, пока мякоть не станет непрозрачной и не начнёт легко разделяться. Добавь укроп, подай с хлебом.'),
 recipe('tuna-pasta', 'Паста с тунцом в томатном соусе', 'main',
   [['pasta', 85], ['tuna', 110], ['tomato', 150], ['tomatoPaste', 18], ['garlic', 4], ['oil', 10]],
   '1. Отвари макароны до готовности, отлей немного воды для соуса. 2. Прогрей рубленый чеснок на масле. Добавь томатную пасту и нарезанные помидоры, туши около 8 минут. 3. Слей жидкость с тунца, отвесь рыбу и разбери вилкой. Вмешай в соус вместе с макаронами и ложкой воды от варки, прогрей и подавай.'),
 recipe('lazy-cabbage-rolls', 'Ленивые голубцы в томатном соусе', 'main',
   [['mince', 130], ['rice', 55], ['cabbage', 140], ['onion', 45], ['tomatoPaste', 22], ['oil', 7]],
   '1. Отвари рис до полуготовности. Тонко нашинкуй капусту, залей кипятком на несколько минут и хорошо отожми. 2. Лук мелко нарежь и припусти на масле. Соедини фарш, капусту, рис и лук. Влажными руками сформируй овальные голубцы. 3. Уложи в форму, разведи томатную пасту горячей водой и залей голубцы до середины. Запекай под крышкой при 180 °C около 40 минут до готовности мяса и риса.'),
 recipe('chicken-stroganoff', 'Курица по-строгановски с картофельным пюре', 'main',
   [['rawChicken', 155], ['rawPotato', 240], ['onion', 55], ['sourCream', 55], ['milk', 40], ['butter', 8], ['flour', 6]],
   '1. Отвари очищенный картофель. Слей воду и разомни с тёплым молоком и половиной масла. 2. Курицу нарежь поперёк волокон тонкими полосками. На оставшемся масле обжарь лук и курицу, слегка присыпь мукой и перемешай. 3. Добавь немного горячей воды и туши до готовности курицы. Убавь нагрев, вмешай сметану и мягко прогрей соус. Подай с пюре.'),
 recipe('oats-apple','Овсянка с фруктами','breakfast',[['oats',100],['apple',180],['banana',100]],'1. Отвесь сухие хлопья и свари на воде по инструкции на упаковке. 2. Вымой яблоко, очисти банан и нарежь фрукты. 3. Добавь их к готовой каше.'),
 recipe('curd-banana','Творог с фруктами','breakfast',[['curd',250],['banana',150],['apple',150]],'1. Вымой яблоко и очисти банан. 2. Нарежь фрукты и смешай с творогом.'),
 recipe('eggs-potato','Яйца с картофелем','breakfast',[['egg',150],['potato',250],['tomato',150],['oil',10]],'1. Отвари яйца вкрутую, охлади и очисти; указан вес съедобной части без скорлупы. 2. Возьми картофель, уже отваренный в мундире, очисти и нарежь. 3. Вымой и нарежь помидор, подай всё с маслом.'),
 recipe('chicken-rice','Курица с рисом','lunch',[['chicken',180],['rice',100],['tomato',150],['oil',10]],'1. Отвесь сухой рис и свари на воде по инструкции на упаковке. 2. Отвесь уже отваренное куриное филе, нарежь его. 3. Вымой и нарежь помидор, подай с рисом, курицей и маслом.'),
 recipe('fish-rice','Минтай с рисом','lunch',[['fish',220],['rice',100],['cucumber',150],['oil',10]],'1. Отвесь сухой рис и свари на воде по инструкции на упаковке. 2. Отвесь уже запечённый минтай без костей. 3. Вымой и нарежь огурец, подай с рисом, рыбой и маслом.'),
 recipe('turkey-potato','Индейка с картофелем','lunch',[['turkey',200],['potato',300],['cucumber',150],['oil',10]],'1. Отвесь уже запечённую индейку и картофель, отваренный в мундире. 2. Очисти картофель и нарежь вместе с индейкой. 3. Вымой и нарежь огурец, подай всё с маслом.'),
 recipe('chicken-broccoli','Курица с брокколи','dinner',[['chicken',200],['broccoli',200],['potato',250],['oil',15]],'1. Отвесь уже отваренное куриное филе, брокколи на пару и картофель, отваренный в мундире. 2. Очисти картофель и нарежь вместе с филе. 3. Подай с брокколи и маслом.'),
 recipe('fish-potato','Треска с картофелем','dinner',[['cod',220],['potato',300],['tomato',150],['oil',15]],'1. Отвесь уже запечённую треску без костей и картофель, отваренный в мундире. 2. Очисти и нарежь картофель. 3. Вымой и нарежь помидор, подай с рыбой, картофелем и маслом.'),
 recipe('turkey-rice','Индейка с рисом','dinner',[['turkey',200],['rice',100],['broccoli',150],['oil',10]],'1. Отвесь сухой рис и свари на воде по инструкции на упаковке. 2. Отвесь уже запечённую индейку и брокколи на пару. 3. Нарежь индейку и подай с рисом, брокколи и маслом.'),
 recipe('cod-broccoli','Треска с брокколи и рисом','dinner',[['cod',220],['rice',100],['broccoli',200],['oil',10]],'1. Отвесь сухой рис и свари на воде по инструкции на упаковке. 2. Отвесь уже запечённую треску без костей и брокколи на пару. 3. Подай с рисом и маслом.'),

 recipe('oats-banana-peanut','Овсянка с бананом и арахисом','breakfast',[['oats',90],['banana',150],['peanut',30]],'1. Отвесь сухие хлопья и свари на воде по инструкции на упаковке. 2. Очисти и нарежь банан. 3. Посыпь кашу бананом и рубленым арахисом.'),
 recipe('chicken-buckwheat','Курица с гречкой и морковью','lunch',[['chicken',180],['buckwheat',90],['carrot',150],['oil',10]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Отвесь уже отваренные куриное филе и морковь. 3. Нарежь филе и морковь, подай с гречкой и маслом.'),
 // dishes for the photos that were waiting for them
 recipe('buckwheat-apple-peanut','Гречка с яблоком и арахисом','breakfast',[['buckwheat',70],['apple',150],['peanut',25],['honey',10]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Вымой яблоко и нарежь кубиками. 3. Выложи гречку в тарелку, сверху яблоко и арахис, полей мёдом.'),
 recipe('oats-apple-peanut','Овсянка с яблоком и арахисом','breakfast',[['oats',80],['apple',150],['peanut',25]],'1. Отвесь сухие хлопья и свари на воде по инструкции на упаковке. 2. Вымой яблоко и нарежь кубиками. 3. Добавь яблоко к готовой каше и посыпь арахисом.'),
 recipe('curd-apple-peanut','Творог с яблоком и арахисом','breakfast',[['curd',220],['apple',150],['peanut',20],['honey',10]],'1. Вымой яблоко и нарежь кубиками. 2. Выложи творог в тарелку, добавь яблоко и арахис. 3. Полей мёдом и перемешай.'),
 recipe('egg-buckwheat-tomato','Гречка с яйцами и помидорами','breakfast',[['buckwheat',60],['egg',110],['tomato',150],['oil',5]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Отвари яйца вкрутую 9 минут, остуди в холодной воде и очисти; указан вес без скорлупы. 3. Нарежь помидоры. Выложи гречку, яйца половинками и помидоры, гречку заправь маслом.'),
 recipe('buckwheat-vegetables-peanut','Гречка с брокколи, морковью и арахисом','main',[['buckwheat',80],['broccoli',150],['carrot',120],['peanut',30],['oil',8]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Приготовь брокколи на пару 5–6 минут и отвари морковь кружками до мягкости. 3. Выложи гречку и овощи, заправь маслом и посыпь арахисом.'),
 recipe('chicken-potato-salad','Курица с картофелем и огурцом','lunch',[['chicken',170],['potato',250],['cucumber',150],['oil',10]],'1. Отвесь уже отваренное куриное филе и картофель, отваренный в мундире. 2. Курицу нарежь пластинами и подрумянь на сухой сковороде. 3. Картофель очисти и нарежь, огурец — кружками. Заправь овощи маслом.'),
 recipe('cod-potato-carrot','Треска с картофелем и морковью','dinner',[['cod',220],['potato',250],['carrot',150],['oil',10]],'1. Отвесь уже запечённую треску без костей и картофель, отваренный в мундире. 2. Отвари морковь кружками до мягкости. 3. Очисти картофель, выложи всё на тарелку и сбрызни маслом.'),
 recipe('curd-potato-tomato','Картофель с творогом и помидорами','main',[['potato',300],['curd',180],['tomato',150],['dill',5],['oil',8]],'1. Отвесь картофель, отваренный в мундире, очисти и нарежь крупными кубиками. 2. Творог разомни вилкой с мелко нарезанным укропом и щепоткой соли. 3. Подай картофель с творогом и нарезанными помидорами, сбрызни маслом.'),
 recipe('egg-broccoli','Яйца с брокколи и картофелем','main',[['egg',110],['broccoli',180],['potato',250],['oil',8]],'1. Отвари яйца вкрутую 9 минут, остуди и очисти; указан вес без скорлупы. 2. Приготовь брокколи на пару 5–6 минут. 3. Отвесь картофель, отваренный в мундире, очисти и нарежь. Выложи всё вместе и заправь маслом.'),
 recipe('egg-potato-cucumber','Картофельный салат с яйцом и огурцом','main',[['potato',280],['egg',110],['cucumber',150],['sourCream',40],['dill',5]],'1. Отвесь картофель, отваренный в мундире, очисти и нарежь кубиками. 2. Отвари яйца вкрутую, остуди, очисти и нарежь; указан вес без скорлупы. 3. Нарежь огурец и укроп, смешай всё со сметаной и посоли по вкусу.'),
 recipe('egg-rice','Рис с яйцами и помидорами','main',[['rice',80],['egg',110],['tomato',150],['oil',8]],'1. Отвесь сухой рис и свари на воде по инструкции на упаковке. 2. Отвари яйца вкрутую 9 минут, остуди и очисти; указан вес без скорлупы. 3. Нарежь помидоры. Выложи рис, яйца половинками и помидоры, рис заправь маслом.'),
 recipe('fish-buckwheat','Минтай с гречкой и брокколи','dinner',[['fish',220],['buckwheat',70],['broccoli',150],['oil',10]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Приготовь брокколи на пару 5–6 минут. 3. Отвесь уже запечённый минтай без костей и подай с гречкой и брокколи, сбрызни маслом.'),
 recipe('rice-broccoli-peanut','Рис с овощами и арахисом','main',[['rice',80],['broccoli',150],['carrot',100],['peanut',30],['oil',8]],'1. Отвесь сухой рис и свари на воде по инструкции на упаковке. 2. Приготовь брокколи на пару и отвари морковь кружками до мягкости. 3. Смешай рис с овощами, заправь маслом и посыпь арахисом.'),
 recipe('turkey-buckwheat','Индейка с гречкой и огурцом','lunch',[['turkey',180],['buckwheat',80],['cucumber',150],['oil',8]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Отвесь уже запечённую индейку и нарежь пластинами. 3. Подай с гречкой и нарезанным огурцом, гречку заправь маслом.'),
 // plant protein for the vegan and vegetarian menus
 recipe('tofu-buckwheat','Тофу с гречкой и брокколи','main',[['tofu',200],['buckwheat',70],['broccoli',150],['oil',12],['garlic',4]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Тофу промокни салфеткой, нарежь кубиками и обжарь на масле с рубленым чесноком до корочки. 3. Приготовь брокколи на пару и подай всё вместе.'),
 recipe('tofu-rice','Жареный тофу с рисом, перцем и морковью','main',[['tofu',200],['rice',70],['pepper',100],['rawCarrot',80],['oil',12]],'1. Отвесь сухой рис и свари на воде по инструкции на упаковке. 2. Тофу промокни, нарежь кубиками и обжарь на масле до корочки, затем переложи. 3. На той же сковороде обжарь соломкой перец и морковь 5 минут, верни тофу и подай с рисом.'),
 // snacks: added on their own when the day's calories don't fit into three meals
 recipe('yogurt-berries','Греческий йогурт с ягодами и орехами','snack',[['yogurt',200],['berries',80],['walnut',15]],'1. Если ягоды замороженные, разморозь их в холодильнике или 1 минуту в микроволновке. 2. Выложи йогурт в миску. 3. Добавь ягоды и порубленные грецкие орехи.'),
 recipe('kefir-banana','Кефир с бананом','snack',[['kefir',300],['banana',120]],'1. Очисти банан и разломи на куски. 2. Взбей с кефиром блендером до однородности или просто съешь банан, запивая кефиром. 3. Пей сразу, пока не расслоилось.'),
 recipe('cheese-sandwich','Бутерброд с сыром и огурцом','snack',[['bread',60],['cheese',30],['cucumber',100]],'1. Нарежь хлеб и сыр тонкими ломтиками. 2. Выложи сыр на хлеб, при желании подогрей минуту в духовке или микроволновке. 3. Подай с нарезанным огурцом.'),
 recipe('apple-peanut','Яблоко с арахисом','snack',[['apple',200],['peanut',30]],'1. Вымой яблоко и нарежь дольками, удали сердцевину. 2. Отмерь порцию арахиса заранее, чтобы не съесть лишнего. 3. Ешь вместе: орехи дают сытость, яблоко — сладость.'),
 recipe('hummus-crispbread','Хумус с хлебцами и огурцом','snack',[['hummus',80],['crispbread',30],['cucumber',120]],'1. Нарежь огурец брусками. 2. Выложи хумус в небольшую миску. 3. Макай хлебцы и огурец в хумус или намажь хумус на хлебцы.'),
 recipe('curd-honey','Творог с мёдом и орехами','snack',[['curd',180],['honey',15],['walnut',15]],'1. Выложи творог в миску и разомни вилкой. 2. Полей мёдом. 3. Посыпь порубленными грецкими орехами и перемешай.'),
 recipe('peanut-crispbread','Хлебцы с арахисовой пастой и бананом','snack',[['crispbread',30],['peanutPaste',25],['banana',120]],'1. Намажь хлебцы тонким слоем арахисовой пасты. 2. Очисти банан и нарежь кружками. 3. Выложи банан на хлебцы и ешь сразу, пока хлебцы хрустят.'),
 recipe('eggs-cucumber','Яйца вкрутую с огурцом и хлебом','snack',[['egg',110],['cucumber',120],['bread',30]],'1. Отвари яйца вкрутую 9 минут, остуди в холодной воде и очисти; указан вес без скорлупы. 2. Нарежь огурец. 3. Подай с ломтиком хлеба, яйца посоли по вкусу.'),
 // more protein for the vegetarian and vegan menus
 recipe('tofu-scramble','Скрэмбл из тофу с помидорами и тостом','breakfast',[['tofu',220],['tomato',120],['onion',30],['oil',8],['bread',60]],'1. Мелко нарежь лук и обжарь на масле 3 минуты. 2. Раскроши тофу руками прямо в сковороду, добавь нарезанные помидоры, соль и щепотку куркумы, если есть. 3. Готовь 5 минут, помешивая, и подай с подсушенным хлебом.'),
 recipe('chickpea-salad','Салат с нутом, огурцом и помидорами','main',[['chickpeas',220],['cucumber',150],['tomato',150],['oil',12],['lemon',15],['bread',40]],'1. Слей жидкость с нута и промой его. 2. Нарежь огурец и помидоры кубиками. 3. Смешай с нутом, заправь маслом, лимонным соком и солью, подай с хлебом.'),
 recipe('lavash-tofu','Лаваш с тофу, хумусом и овощами','lunch',[['lavash',80],['tofu',170],['hummus',40],['cucumber',100],['tomato',100]],'1. Тофу нарежь брусками и обжарь на сухой сковороде до корочки, посоли. 2. Намажь лаваш хумусом, выложи тофу и нарезанные овощи. 3. Сверни плотным рулетом и разрежь пополам.'),
 recipe('lentil-tofu','Красная чечевица с тофу и морковью','main',[['lentils',80],['tofu',170],['rawCarrot',100],['onion',40],['oil',10]],'1. Промой чечевицу и свари в подсоленной воде 15 минут до мягкости. 2. Обжарь на масле лук и тёртую морковь, добавь тофу кубиками и подрумянь 5 минут. 3. Смешай с чечевицей и прогрей ещё 2 минуты.'),
 recipe('liver-buckwheat','Куриная печень с луком и гречкой','main',[['liver',170],['buckwheat',80],['onion',60],['rawCarrot',60],['sourCream',30],['oil',8]],'1. Отвесь сухую гречку и свари на воде по инструкции на упаковке. 2. Обжарь на масле нарезанный лук и тёртую морковь 5 минут. Добавь печень, срезав плёнки, и жарь 5–6 минут, переворачивая: внутри она должна стать светлой, без крови. 3. Вмешай сметану, посоли и прогрей минуту. Подавай с гречкой.'),
 recipe('lentil-egg','Красная чечевица с яйцом и жареным луком','main',[['lentils',90],['egg',110],['onion',60],['tomato',150],['oil',10]],'1. Промой чечевицу и свари в подсоленной воде 15 минут до мягкости. 2. Отвари яйца вкрутую 9 минут; указан вес без скорлупы. Пока варятся, обжарь лук на масле до золотистого цвета. 3. Смешай чечевицу с луком, выложи сверху яйца половинками, рядом нарезанный помидор.'),
 recipe('chicken-lentils','Курица с зелёной чечевицей и морковью','main',[['chicken',150],['greenLentils',70],['rawCarrot',80],['onion',40],['oil',8]],'1. Промой зелёную чечевицу и вари 25–30 минут до мягкости, в конце посоли. 2. Отвесь уже отваренное куриное филе и нарежь кубиками. 3. Обжарь на масле лук и тёртую морковь, добавь курицу и чечевицу, прогрей 3 минуты.'),
 recipe('edamame','Эдамаме с солью','snack',[['edamame',180]],'1. Опусти замороженные бобы эдамаме в кипящую подсоленную воду. 2. Вари 4–5 минут и откинь на дуршлаг. 3. Посоли крупной солью и ешь, выдавливая бобы из стручков.'),
 recipe('soy-banana','Соевое молоко с бананом и арахисом','snack',[['soyMilk',300],['banana',120],['peanut',15]],'1. Очисти банан и разломи на куски. 2. Взбей с соевым молоком и арахисом блендером до однородности. 3. Пей сразу, пока коктейль не расслоился.'),
 recipe('curd-omelette','Омлет с творогом и зеленью','breakfast',[['egg',165],['curd',100],['dill',5],['oil',5],['bread',40]],'1. Взбей яйца с творогом и щепоткой соли, добавь рубленый укроп. 2. Вылей на разогретую сковороду с маслом, накрой крышкой и готовь на слабом огне 6–7 минут. 3. Подай с ломтиком хлеба.'),
 recipe('yogurt-oats','Овсянка с греческим йогуртом и ягодами','breakfast',[['oats',60],['yogurt',200],['berries',80],['honey',8]],'1. Отвесь сухие хлопья и свари на воде по инструкции на упаковке, дай немного остыть. 2. Выложи в миску, сверху греческий йогурт. 3. Добавь ягоды и полей мёдом.'),
 recipe('soy-protein-shake','Протеиновый коктейль на соевом молоке с бананом','snack',[['soyProtein',30],['soyMilk',250],['banana',100]],'1. Очисти банан и разломи на куски. 2. Взбей блендером с соевым молоком и протеином 30 секунд. 3. Пей сразу; без блендера протеин размешай в шейкере, а банан съешь отдельно.'),
 recipe('oats-soy-protein','Овсянка на соевом молоке с протеином и ягодами','breakfast',[['oats',60],['soyMilk',250],['soyProtein',25],['berries',80]],'1. Свари хлопья на соевом молоке по инструкции на упаковке. 2. Сними с огня, дай остыть пару минут и вмешай протеин, чтобы не свернулся. 3. Добавь ягоды.'),
 recipe('mung-tofu','Маш с тофу и овощами','main',[['mung',70],['tofu',180],['rawCarrot',80],['onion',40],['oil',10]],'1. Промой маш и свари в подсоленной воде 25–30 минут до мягкости. 2. Обжарь на масле лук и тёртую морковь, добавь тофу кубиками и подрумянь 5 минут. 3. Смешай с машем и прогрей ещё 2 минуты.'),
 recipe('feta-chickpea-salad','Салат с фетой и нутом','main',[['feta',60],['chickpeas',160],['cucumber',150],['tomato',150],['oil',8],['bread',40]],'1. Слей жидкость с нута и промой его. 2. Нарежь огурец, помидоры и фету кубиками. 3. Смешай всё, заправь маслом и подай с хлебом.'),
 // ready high-protein products: a snack in a minute, mostly from the shelf
 recipe('protein-bar-apple','Протеиновый батончик с яблоком','snack',[['proteinBar',60],['apple',150]],'1. Вымой яблоко и нарежь дольками. 2. Съешь вместе с батончиком. Удобно взять с собой на работу или в зал.'),
 recipe('protein-pudding-berries','Протеиновый пудинг с ягодами','snack',[['proteinPudding',200],['berries',60]],'1. Если ягоды замороженные, разморозь их в холодильнике или 1 минуту в микроволновке. 2. Выложи ягоды поверх пудинга прямо в стаканчике или в миске.'),
 recipe('protein-yogurt-walnut','Высокобелковый йогурт с грецким орехом','snack',[['proteinYogurt',250],['walnut',15]],'1. Поруби орехи ножом. 2. Посыпь ими йогурт и перемешай.'),
 recipe('protein-bar-kefir','Протеиновый батончик и кефир','snack',[['proteinBar',60],['kefir',250]],'1. Налей кефир в стакан. 2. Съешь батончик, запивая кефиром. Хорошо после тренировки.'),
 recipe('curd-protein-pudding','Творог с протеиновым пудингом','snack',[['curd',150],['proteinPudding',200]],'1. Выложи творог в миску. 2. Залей пудингом и перемешай до однородного крема, при желании взбей вилкой.'),
 recipe('protein-yogurt-oats','Овсянка с высокобелковым йогуртом и бананом','breakfast',[['oats',50],['proteinYogurt',250],['banana',100]],'1. Залей хлопья 100 мл кипятка, накрой и оставь на 5 минут. 2. Остуди пару минут и вмешай йогурт. 3. Нарежь банан кружками и выложи сверху.'),
 recipe('egg-lavash-roll','Ролл из лаваша с яйцом, сыром и овощами','breakfast',[['lavash',60],['egg',110],['cheese',25],['tomato',100],['cucumber',80],['oil',4]],'1. Взбей яйца с щепоткой соли и вылей на сковороду с маслом тонким блином. 2. Через минуту переверни, посыпь тёртым сыром. 3. Выложи на лаваш, добавь нарезанные помидор и огурец, сверни рулетом и разрежь пополам.'),
 recipe('irbit-yogurt-banana','Йогурт Ирбитский с коллагеном и бананом','snack',[['irbitYogurt',250],['banana',120]],'1. Нарежь банан кружками. 2. Залей йогуртом или ешь банан, запивая йогуртом.'),
 recipe('irbit-overnight-oats','Ленивая овсянка на йогурте с коллагеном и ягодами','breakfast',[['oats',50],['irbitYogurt',300],['berries',60]],'1. Вечером смешай хлопья с йогуртом в банке или контейнере. 2. Добавь ягоды, закрой и убери в холодильник на ночь. 3. Утром перемешай, можно есть холодной.'),
 recipe('protein-curd-berries','Высокобелковый творожный продукт с ягодами','snack',[['proteinCurd',250],['berries',60]],'1. Если ягоды замороженные, разморозь их. 2. Выложи творожный продукт в миску и добавь ягоды.'),
 recipe('protein-curd-crispbread','Хлебцы с творожным кремом, огурцом и укропом','breakfast',[['crispbread',30],['proteinCurd',200],['cucumber',120],['dill',5]],'1. Поруби укроп и вмешай в творожный продукт, посоли и поперчи. 2. Намажь на хлебцы. 3. Выложи сверху тонкие ломтики огурца.'),
 recipe('skyr-honey-walnut','Скир с мёдом и грецким орехом','snack',[['skyr',150],['honey',10],['walnut',15]],'1. Выложи скир в миску. 2. Полей мёдом и посыпь порубленными орехами.'),
 recipe('skyr-oats-apple','Скир с овсянкой и печёным яблоком','breakfast',[['skyr',300],['oats',40],['apple',150]],'1. Нарежь яблоко дольками и запеки в микроволновке 3–4 минуты. 2. Залей хлопья 80 мл кипятка на 5 минут. 3. Смешай овсянку со скиром и выложи сверху яблоко.'),
 // high-protein home cooking: whey in baking and porridge, red fish and seafood, cutlets, quick sandwiches
 recipe('protein-pancakes','Протеиновые панкейки с бананом','breakfast',[['oats',40],['egg',55],['whey',25],['banana',100],['milk',60],['oil',4]],'1. Измельчи хлопья в блендере в муку. 2. Добавь яйцо, протеин, половину банана и молоко, взбей до густого теста. 3. Жарь небольшие панкейки на смазанной маслом сковороде по 1–2 минуты с каждой стороны. 4. Подай с оставшимся бананом.'),
 recipe('egg-white-omelette','Белковый омлет с индейкой и шпинатом','breakfast',[['eggWhite',200],['egg',55],['turkey',60],['spinach',50],['wholeBread',40],['oil',4]],'1. Взбей белки с яйцом и щепоткой соли. 2. На масле обжарь шпинат 1 минуту, добавь нарезанную индейку. 3. Залей яйцами, накрой крышкой и готовь на слабом огне 5–6 минут. 4. Подай с хлебом.'),
 recipe('protein-syrniki','Сырники с протеином и йогуртом','breakfast',[['curd',200],['egg',55],['whey',20],['flour',15],['oil',6],['yogurt',60]],'1. Разомни творог, вмешай яйцо, протеин и муку. 2. Сформируй шайбы, обжарь на масле с двух сторон по 2 минуты. 3. Подержи под крышкой на слабом огне ещё 4 минуты. 4. Подай с йогуртом.'),
 recipe('protein-porridge','Овсянка на молоке с протеином и ягодами','breakfast',[['oats',50],['milk',200],['whey',25],['berries',60]],'1. Свари хлопья на молоке, помешивая, 4–5 минут. 2. Сними с огня, дай минуту остыть и вмешай протеин — в кипящей каше он свернётся. 3. Выложи сверху ягоды.'),
 recipe('curd-frittata','Фриттата с творогом, перцем и шпинатом','breakfast',[['egg',110],['curd',80],['pepper',60],['spinach',40],['cheese',20],['oil',4]],'1. Нарежь перец, обжарь на масле в сковороде, которую можно ставить в духовку, добавь шпинат. 2. Взбей яйца с творогом, посоли, залей овощи. 3. Посыпь тёртым сыром и запекай 12–15 минут при 180 °C. Можно сразу на 2–3 порции.'),
 recipe('turkey-cutlets','Котлеты из индейки с гречкой','main',[['turkeyMince',180],['onion',30],['egg',15],['buckwheat',60],['cucumber',100],['oil',6]],'1. Отвари гречку. 2. Мелко натри лук, смешай с фаршем, яйцом, солью и перцем. 3. Сформируй котлеты и обжарь на масле по 3 минуты с каждой стороны, затем потуши под крышкой 10 минут с ложкой воды. 4. Подай с гречкой и огурцом. Котлеты хорошо замораживаются.'),
 recipe('salmon-bulgur','Горбуша с булгуром и огурцом','main',[['salmon',170],['bulgur',60],['cucumber',100],['lemon',15],['oil',5],['dill',3]],'1. Залей булгур кипятком в пропорции 1:2 и вари 10 минут. 2. Посоли рыбу, сбрызни лимоном и запеки 15 минут при 200 °C. 3. Смешай булгур с нарезанным огурцом, укропом и маслом, подай с рыбой.'),
 recipe('shrimp-pasta','Паста с креветками в томатном соусе','main',[['shrimp',150],['pasta',80],['tomato',150],['garlic',5],['oil',8]],'1. Отвари пасту. 2. Обжарь на масле рубленый чеснок 30 секунд, добавь нарезанные помидоры и туши 5 минут. 3. Положи креветки и готовь 2–3 минуты, пока не порозовеют. 4. Смешай с пастой.'),
 recipe('squid-rice','Кальмары, тушённые со сметаной, и рис','main',[['squid',180],['rice',70],['onion',40],['rawCarrot',50],['sourCream',30],['oil',5]],'1. Отвари рис. 2. Нарежь кальмары кольцами. 3. Обжарь лук и морковь на масле 5 минут, добавь кальмары и сметану. 4. Туши не дольше 3 минут — дольше кальмар станет резиновым. 5. Подай с рисом.'),
 recipe('beef-beans','Говядина с фасолью и перцем','main',[['beef',150],['beans',120],['pepper',80],['onion',40],['tomatoPaste',15],['oil',6]],'1. Нарежь говядину кубиками и обжарь на масле. 2. Добавь лук, томатную пасту и стакан воды, туши под крышкой 40 минут. 3. Положи перец и фасоль, туши ещё 10 минут. Хорошо готовится сразу на несколько дней.'),
 recipe('chicken-shawarma','Шаурма с курицей и йогуртовым соусом','main',[['chicken',150],['lavash',70],['yogurt',60],['cucumber',80],['tomato',80],['garlic',3]],'1. Смешай йогурт с тёртым чесноком и солью. 2. Нарежь курицу, огурец и помидор. 3. Смажь лаваш соусом, выложи начинку и сверни. 4. Подрумянь на сухой сковороде по минуте с каждой стороны.'),
 recipe('tuna-egg-salad','Салат с тунцом, яйцом и фасолью','main',[['tuna',120],['egg',110],['beans',100],['cucumber',100],['oil',6],['wholeBread',40]],'1. Свари яйца вкрутую, 9 минут. 2. Слей жидкость с тунца и фасоли. 3. Нарежь яйца и огурец, смешай всё и заправь маслом. 4. Подай с хлебом.'),
 recipe('protein-cocoa-cream','Творожный крем с протеином и какао','snack',[['curd',200],['whey',15],['cocoa',8],['milk',30]],'1. Сложи всё в миску. 2. Взбей вилкой или погружным блендером до гладкого крема. Вкус как у десерта.'),
 recipe('tuna-sandwich','Сэндвич с тунцом и огурцом','snack',[['wholeBread',70],['tuna',80],['cucumber',60],['yogurt',30]],'1. Слей жидкость с тунца и разомни его вилкой с йогуртом. 2. Намажь на хлеб, выложи ломтики огурца и накрой вторым ломтиком.'),
 recipe('protein-nice-cream','Протеиновое мороженое из банана','snack',[['banana',150],['whey',25],['milk',80]],'1. Нарежь банан кружками и заморозь (можно заранее, на несколько порций). 2. Пробей в блендере с протеином и молоком до густоты мороженого. Ешь сразу.'),
 recipe('mug-curd-cake','Творожный кекс в кружке','snack',[['curd',120],['egg',55],['whey',15],['cocoa',5]],'1. Смешай всё в большой кружке до однородности. 2. Поставь в микроволновку на 2–2,5 минуты на полную мощность. 3. Дай постоять минуту.'),
 recipe('eggs-hummus','Яйца с хумусом и хлебцами','snack',[['egg',110],['hummus',50],['crispbread',20],['cucumber',60]],'1. Свари яйца вкрутую, 9 минут. 2. Разрежь пополам и выложи сверху хумус. 3. Подай с хлебцами и огурцом.'),
 recipe('protein-peanut-shake','Протеиновый коктейль с арахисовой пастой и бананом','snack',[['milk',300],['whey',30],['peanutPaste',15],['oats',30],['banana',100]],'1. Сложи всё в блендер. 2. Взбей до однородности, минуту. Хорошо после тренировки.'),
 // 32 more protein dishes: grainy and soft cheeses, quinoa, mushrooms, mackerel, liver, meatballs, quick rolls
 recipe('grain-curd-toast','Тост с зернёным творогом и помидором','breakfast',[['wholeBread',60],['grainCurd',150],['tomato',100],['dill',3]],'1. Подсуши хлеб в тостере или на сухой сковороде. 2. Выложи сверху зернёный творог. 3. Добавь ломтики помидора, укроп, соль и перец.'),
 recipe('ricotta-pancakes','Оладьи из рикотты с ягодами','breakfast',[['ricotta',150],['egg',55],['flour',30],['oil',6],['berries',60]],'1. Смешай рикотту, яйцо и муку в густое тесто. 2. Выкладывай ложкой на сковороду с маслом и жарь по 2 минуты с каждой стороны на среднем огне. 3. Подай с ягодами.'),
 recipe('egg-tortilla-wrap','Буррито с яйцом, сыром и шпинатом','breakfast',[['tortilla',60],['egg',110],['cheese',20],['spinach',40],['oil',4]],'1. Обжарь шпинат на масле минуту. 2. Влей взбитые яйца и помешивай до мягкой болтуньи. 3. Выложи на тортилью, посыпь тёртым сыром и сверни.'),
 recipe('quinoa-yogurt-bowl','Киноа с греческим йогуртом и ягодами','breakfast',[['quinoa',50],['yogurt',200],['berries',80],['honey',8]],'1. Промой киноа и отвари в двойном объёме воды 15 минут, остуди (можно сварить с вечера). 2. Выложи йогурт в миску, сверху киноа и ягоды. 3. Полей мёдом.'),
 recipe('ham-omelette','Омлет с куриной ветчиной и помидором','breakfast',[['egg',165],['hamChicken',60],['tomato',100],['wholeBread',40],['oil',4]],'1. Нарежь ветчину и помидор. 2. Обжарь ветчину на масле минуту, добавь помидор. 3. Залей взбитыми яйцами, накрой и готовь 4–5 минут на слабом огне. 4. Подай с хлебом.'),
 recipe('curd-oats-casserole','Творожная запеканка с овсянкой и яблоком','breakfast',[['curd5',200],['oats',30],['egg',55],['apple',100],['oil',3]],'1. Смешай творог, хлопья и яйцо. 2. Натри яблоко и вмешай. 3. Выложи в смазанную форму и запекай 30 минут при 180 °C. Можно сразу на несколько завтраков.'),
 recipe('mushroom-omelette','Омлет с шампиньонами и сыром','breakfast',[['egg',110],['eggWhite',100],['mushrooms',100],['cheese',20],['oil',5],['bread',40]],'1. Нарежь грибы и обжарь на масле 5 минут. 2. Взбей яйца с белками, посоли, залей грибы. 3. Посыпь сыром, накрой и готовь 5 минут. 4. Подай с хлебом.'),
 recipe('protein-oat-muffins','Овсяные маффины с протеином и бананом','breakfast',[['oats',50],['whey',25],['egg',55],['banana',80],['milk',50]],'1. Разомни банан, смешай с яйцом, молоком, хлопьями и протеином. 2. Разложи по формочкам для маффинов. 3. Выпекай 18–20 минут при 180 °C.'),
 recipe('egg-mozzarella-toast','Тост с яйцом, моцареллой и помидором','breakfast',[['wholeBread',60],['egg',110],['mozzarella',30],['tomato',80]],'1. Свари яйца пашот (3 минуты в кипящей воде) или всмятку. 2. Подсуши хлеб, выложи ломтики помидора и моцареллы. 3. Сверху яйца, соль и перец.'),
 recipe('adygei-crispbread','Хлебцы с адыгейским сыром, яйцом и огурцом','breakfast',[['crispbread',30],['adygei',60],['egg',55],['cucumber',100]],'1. Свари яйцо вкрутую, 9 минут. 2. Нарежь сыр, яйцо и огурец ломтиками. 3. Выложи на хлебцы.'),
 recipe('chicken-quinoa-salad','Киноа с курицей и овощами','main',[['chicken',140],['quinoa',60],['cucumber',100],['tomato',100],['oil',8],['lemon',10]],'1. Отвари киноа 15 минут и остуди. 2. Нарежь курицу, огурец и помидор. 3. Смешай всё, заправь маслом и лимонным соком.'),
 recipe('thigh-rice-broccoli','Куриные бёдра с рисом и брокколи','main',[['chickenThigh',180],['rice',70],['rawBroccoli',120],['oil',5],['garlic',3]],'1. Отвари рис. 2. Натри бёдра солью и чесноком, обжарь на масле по 5 минут с каждой стороны, затем 10 минут под крышкой. 3. Отвари или приготовь на пару брокколи 5 минут. 4. Подай всё вместе.'),
 recipe('mackerel-potato','Скумбрия, запечённая с картофелем','main',[['mackerel',150],['rawPotato',220],['onion',30],['lemon',10],['oil',3]],'1. Нарежь картофель дольками, смешай с маслом и солью, запекай 15 минут при 200 °C. 2. Выложи сверху филе скумбрии и кольца лука, сбрызни лимоном. 3. Запекай ещё 20 минут.'),
 recipe('beef-liver-mash','Говяжья печень с луком и картофельным пюре','main',[['beefLiver',150],['onion',40],['rawPotato',200],['milk',40],['oil',6]],'1. Отвари картофель и разомни с горячим молоком. 2. Нарежь печень полосками, обжарь на масле по 2 минуты с каждой стороны. 3. Добавь лук и готовь ещё 5 минут — дольше печень станет жёсткой.'),
 recipe('turkey-white-beans','Рагу из индейки с белой фасолью','main',[['rawTurkey',150],['whiteBeans',50],['rawCarrot',60],['tomato',120],['onion',30],['oil',5]],'1. Замочи фасоль на ночь и отвари до мягкости, около часа (или возьми 130 г консервированной). 2. Обжарь индейку кубиками с луком и морковью. 3. Добавь помидоры и фасоль, туши 20 минут. Хорошо готовится на несколько дней.'),
 recipe('chicken-mushroom-buckwheat','Гречка с курицей и грибами','main',[['rawChicken',150],['buckwheat',70],['mushrooms',120],['onion',30],['oil',6]],'1. Отвари гречку. 2. Обжарь курицу кусочками на масле 7 минут. 3. Добавь лук и нарезанные грибы, жарь ещё 7 минут. 4. Смешай с гречкой.'),
 recipe('beef-bulgur','Булгур с говядиной и перцем','main',[['beef',130],['bulgur',60],['pepper',80],['onion',30],['oil',6]],'1. Обжарь говядину кубиками на масле, добавь лук и стакан воды, туши 30 минут. 2. Добавь перец и булгур, долей 150 мл воды. 3. Готовь под крышкой 12 минут, пока булгур не впитает воду.'),
 recipe('tuna-rice-bowl','Боул с тунцом, рисом, яйцом и огурцом','main',[['tuna',120],['rice',70],['cucumber',100],['egg',55],['sesame',5],['oil',4]],'1. Отвари рис и яйцо (вкрутую, 9 минут). 2. Слей жидкость с тунца. 3. Выложи в миску рис, тунец, нарезанные огурец и яйцо. 4. Сбрызни маслом и посыпь кунжутом.'),
 recipe('chicken-quesadilla','Кесадилья с курицей и сыром','main',[['tortilla',70],['chicken',120],['cheese',30],['pepper',60],['tomato',60]],'1. Нарежь курицу, перец и помидор. 2. Выложи на половину тортильи, посыпь тёртым сыром и накрой второй половиной. 3. Подрумянь на сухой сковороде по 2 минуты с каждой стороны.'),
 recipe('cod-curd-crust','Треска под творожно-сырной корочкой с булгуром','main',[['rawCod',200],['curd',50],['cheese',20],['bulgur',60],['dill',3],['oil',3]],'1. Отвари булгур 10 минут. 2. Смешай творог с тёртым сыром и укропом. 3. Выложи рыбу в смазанную форму, сверху творожную массу. 4. Запекай 20 минут при 190 °C.'),
 recipe('turkey-meatball-soup','Суп с фрикадельками из индейки','main',[['turkeyMince',150],['rawPotato',120],['rawCarrot',50],['onion',30],['egg',15],['dill',3]],'1. Смешай фарш с яйцом и солью, скатай маленькие шарики. 2. Вскипяти литр воды, положи нарезанный картофель, морковь и лук, вари 10 минут. 3. Опусти фрикадельки и вари ещё 10 минут. 4. Посыпь укропом.'),
 recipe('shrimp-fried-rice','Жареный рис с креветками и яйцом','main',[['shrimp',120],['rice',70],['egg',55],['pepper',60],['oil',7],['garlic',3]],'1. Отвари рис заранее и остуди — так он не слипнется. 2. Обжарь на масле чеснок и перец 2 минуты, добавь креветки на 2 минуты. 3. Сдвинь всё в сторону, вбей яйцо и перемешай. 4. Добавь рис и жарь ещё 3 минуты.'),
 recipe('squid-egg-salad','Салат с кальмаром, яйцом и огурцом','main',[['squid',150],['egg',110],['cucumber',120],['yogurt',50],['wholeBread',40]],'1. Опусти кальмар в кипящую воду на 1–2 минуты, остуди и нарежь кольцами. 2. Свари яйца вкрутую. 3. Нарежь яйца и огурец, смешай с кальмаром и йогуртом, посоли. 4. Подай с хлебом.'),
 recipe('beef-meatballs-pasta','Тефтели из говядины в томатном соусе с пастой','main',[['mince',150],['pasta',70],['tomato',150],['onion',30],['oil',4]],'1. Смешай фарш с половиной тёртого лука и солью, скатай тефтели. 2. Обжарь их на масле со всех сторон. 3. Добавь оставшийся лук и нарезанные помидоры, туши под крышкой 15 минут. 4. Отвари пасту и подай с тефтелями.'),
 recipe('grain-curd-berries','Зернёный творог с ягодами','snack',[['grainCurd',200],['berries',80]],'1. Выложи творог в миску. 2. Добавь ягоды — замороженные разморозь заранее.'),
 recipe('ricotta-protein-berries','Рикотта с протеином и ягодами','snack',[['ricotta',150],['whey',15],['berries',60]],'1. Смешай рикотту с протеином до гладкого крема. 2. Выложи сверху ягоды.'),
 recipe('mozzarella-tomato','Моцарелла с помидорами и хлебцами','snack',[['mozzarella',60],['tomato',150],['crispbread',20]],'1. Нарежь моцареллу и помидоры кружками. 2. Посоли и поперчи. 3. Подай с хлебцами.'),
 recipe('ham-lavash-roll','Ролл из лаваша с куриной ветчиной и творожным кремом','snack',[['lavash',40],['hamChicken',70],['proteinCurd',60],['cucumber',60]],'1. Смажь лаваш творожным продуктом. 2. Выложи ломтики ветчины и огурца. 3. Плотно сверни и разрежь пополам.'),
 recipe('kefir-protein-shake','Кефирный коктейль с протеином и ягодами','snack',[['kefir',300],['whey',20],['berries',80]],'1. Сложи кефир, протеин и ягоды в блендер. 2. Взбей до однородности, около минуты. Пей сразу.'),
 recipe('curd-banana-cocoa','Творог с бананом и какао','snack',[['curd5',180],['banana',100],['cocoa',5]],'1. Разомни банан вилкой. 2. Смешай с творогом и какао до крема.'),
 recipe('egg-white-muffins','Белковые маффины с сыром и перцем','snack',[['eggWhite',150],['egg',55],['cheese',20],['pepper',60],['spinach',30]],'1. Мелко нарежь перец и шпинат, разложи по формочкам. 2. Взбей белки с яйцом и солью, залей овощи. 3. Посыпь сыром и выпекай 20 минут при 180 °C. Хранятся в холодильнике 3 дня.'),
 recipe('tuna-egg-crispbread','Хлебцы с паштетом из тунца и яйца','snack',[['crispbread',30],['tuna',80],['egg',55],['yogurt',30],['cucumber',50]],'1. Свари яйцо вкрутую, 9 минут. 2. Разомни вилкой тунец, яйцо и йогурт в паштет. 3. Намажь на хлебцы и выложи сверху ломтики огурца.'),
 recipe('protein-drink-banana','Высокобелковый кисломолочный напиток и банан','snack',[['proteinDrink',250],['banana',120]],'1. Охлади напиток. 2. Выпей вместе с бананом — удобно сразу после тренировки.'),
 // more everyday lunches and dinners
 recipe('turkey-pasta','Паста с индейкой и томатами','main',[['pasta',80],['turkey',150],['tomato',150],['onion',40],['oil',8]],'1. Отвари макароны по инструкции на упаковке. 2. Нарежь лук и обжарь на масле 3 минуты. 3. Добавь нарезанную запечённую индейку и помидоры, туши 7 минут. 4. Смешай с макаронами, посоли и поперчи.'),
 recipe('chicken-cabbage','Тушёная капуста с курицей','main',[['chicken',160],['cabbage',250],['rawCarrot',60],['onion',40],['tomatoPaste',15],['oil',8]],'1. Нашинкуй капусту, натри морковь, нарежь лук. 2. Обжарь лук и морковь на масле 5 минут. 3. Добавь капусту и полстакана воды, туши под крышкой 25 минут. 4. Вмешай томатную пасту и нарезанную курицу, туши ещё 10 минут, посоли.'),
 recipe('cod-rice-pepper','Треска с рисом и болгарским перцем','main',[['cod',180],['rice',70],['pepper',120],['oil',8],['lemon',15]],'1. Отвари рис. 2. Выложи треску и нарезанный полосками перец на противень, сбрызни маслом, посоли. 3. Запекай 20 минут при 190 °C. 4. Подай с рисом, полей лимонным соком.'),
 recipe('beef-buckwheat','Говядина, тушённая с гречкой и морковью','main',[['beef',150],['buckwheat',70],['onion',50],['rawCarrot',60],['oil',8]],'1. Нарежь говядину кубиками и обжарь на масле до корочки. 2. Добавь лук и морковь, жарь 5 минут. 3. Залей водой, чтобы покрыла мясо, туши под крышкой 50 минут. 4. Всыпь промытую гречку, долей 150 мл воды и туши ещё 20 минут, посоли.'),
]
export const RECIPES = RECIPE_LIST.map(r => ({ ...r, minutes: MINUTES[r.id] ?? 30 }))
/** Dishes with a photo in public/images/recipes; the rest (snacks, the tofu dishes for now) get a drawn icon. */
export { RECIPE_PHOTOS } from './DishPhoto'
