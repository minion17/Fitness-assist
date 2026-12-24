// An emoji for a product by its name/category: the diary reads faster with a picture per line.
const RULES: [RegExp, string][] = [
  [/пицц/, '🍕'], [/бургер|шаурм|сэндвич|ролл|хот-?дог/, '🍔'], [/суши|сашими/, '🍣'], [/суп|борщ|щи\b|солянк/, '🍲'],
  [/кофе|капучино|латте|эспрессо|американо/, '☕'], [/чай/, '🍵'], [/сок|морс|компот|лимонад|газиров|напитк|(?:^|[^\p{L}])(?:кола|колы|пепси|pepsi|cola)(?=$|[^\p{L}])/u, '🧃'], [/пиво|вино/, '🍷'],
  [/шоколад|конфет|печень|торт|пирожн|вафл|мороженое|десерт|пончик/, '🍫'], [/мёд|мед\b|варень|сахар/, '🍯'],
  // dishes first ("овсянка на молоке" is porridge, not milk)
  [/овсян|каш|мюсли|гранол|хлопь|гречк|киноа|булгур|пшен|перлов|кускус/, '🥣'], [/рис/, '🍚'], [/макарон|паст|спагет|лапш/, '🍝'],
  [/яйц|омлет|яичниц/, '🥚'], [/сыр/, '🧀'], [/йогурт|кефир|молок|ряженк|творог|сметан|сливк/, '🥛'],
  [/рыб|лосос|семг|тунец|треск|форел|сельд|кревет|кальмар|краб/, '🐟'],
  [/кур|индейк|утк|грудк|бедр|крыл/, '🍗'], [/говя|свин|баран|телят|фарш|котлет|стейк|колбас|сосиск|ветчин|бекон|мяс/, '🥩'],
  [/хлеб|батон|лаваш|булк|тост|багет|хлебц/, '🍞'], [/картоф|пюре|фри/, '🥔'],
  [/банан/, '🍌'], [/яблок/, '🍎'], [/апельсин|мандарин|грейпфрут|лимон/, '🍊'], [/клубник|малин|черник|ягод|вишн/, '🍓'],
  [/виноград/, '🍇'], [/груш|персик|абрикос|слив|киви|манго|ананас|фрукт/, '🍑'], [/авокадо/, '🥑'],
  [/орех|миндал|арахис|кешью|фисташ|семечк/, '🥜'], [/огур|помидор|томат|салат|капуст|морков|перец|брокол|овощ|кабач|баклаж|лук/, '🥗'],
  [/протеин|гейнер|батончик/, '💪'],
]

export function foodIcon(name: string, category?: string | null): string {
  const normalized = (text: string) => text.toLowerCase().replace(/ё/g, 'е')
  const title = normalized(name), group = normalized(category ?? '')
  // A flavour is not the product itself.
  if (/спортивн.*питан/.test(group) && /протеин|гейнер|креатин|коллаген|аминокислот|изотоник|батончик/.test(title)) return '💪'
  return RULES.find(([re]) => re.test(title))?.[1]
    ?? RULES.find(([re]) => re.test(normalized(category ?? '')))?.[1] ?? '🍽'
}

// The emoji as a picture (Twemoji, public/emoji): Windows, Android and iOS each draw emoji their own way,
// and some of them look odd as food icons (rice on Windows is a white dome on red). One set looks the same everywhere.
export function emojiSrc(emoji: string): string {
  const code = [...emoji].filter((c) => c !== '\ufe0f').map((c) => c.codePointAt(0)!.toString(16)).join('-')
  return `${import.meta.env.BASE_URL}emoji/${code}.svg`
}
