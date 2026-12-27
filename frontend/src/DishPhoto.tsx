import { emojiSrc, foodIcon } from './foodIcon'

/** Recipes with a photo in public/images/recipes (MealPlan.test checks every recipe has one). Kept here, not in the
 * catalog, so screens that only show a photo don't load the whole meal planner. */
export const RECIPE_PHOTOS: ReadonlySet<string> = new Set(['apple-pancakes', 'apple-peanut', 'banana-oat-pancakes', 'bean-chili', 'beef-goulash', 'buckwheat-apple-peanut', 'buckwheat-vegetables-peanut', 'cheese-omelette', 'cheese-sandwich', 'chicken-broccoli', 'chicken-buckwheat', 'chicken-lentils', 'chicken-noodle-soup', 'chicken-pilaf', 'chicken-potato-salad', 'chicken-rice', 'chicken-stroganoff', 'chickpea-curry', 'chickpea-salad', 'cod-broccoli', 'cod-potato-carrot', 'curd-apple-peanut', 'curd-banana', 'curd-casserole', 'curd-honey', 'curd-omelette', 'curd-potato-tomato', 'edamame', 'egg-broccoli', 'egg-buckwheat-tomato', 'egg-potato-cucumber', 'egg-rice', 'eggs-cucumber', 'eggs-potato', 'feta-chickpea-salad', 'fish-buckwheat', 'fish-chowder', 'fish-potato', 'fish-rice', 'hummus-crispbread', 'hummus-toast', 'kefir-banana', 'lavash-tofu', 'lazy-cabbage-rolls', 'lentil-egg', 'lentil-pasta', 'lentil-soup', 'lentil-tofu', 'liver-buckwheat', 'millet-pumpkin', 'mujadara', 'mung-tofu', 'navy-pasta', 'oats-apple', 'oats-apple-peanut', 'oats-banana-peanut', 'oats-soy-protein', 'pea-soup', 'peanut-crispbread', 'potato-mince-bake', 'potato-vegetables', 'rice-broccoli-peanut', 'rice-vegetables', 'shakshuka', 'soy-banana', 'soy-protein-shake', 'stuffed-peppers', 'syrniki', 'tofu-buckwheat', 'tofu-rice', 'tofu-scramble', 'tuna-pasta', 'turkey-buckwheat', 'turkey-potato', 'turkey-rice', 'yogurt-berries', 'yogurt-oats', 'protein-bar-apple', 'protein-bar-kefir', 'protein-pudding-berries', 'curd-protein-pudding', 'protein-yogurt-walnut', 'protein-yogurt-oats', 'irbit-yogurt-banana', 'irbit-overnight-oats', 'protein-curd-berries', 'protein-curd-crispbread', 'skyr-honey-walnut', 'skyr-oats-apple', 'protein-drink-banana', 'egg-lavash-roll', 'turkey-pasta', 'chicken-cabbage', 'cod-rice-pepper', 'beef-buckwheat',
  'menemen', 'galette-ham-egg', 'french-toast-berries', 'pumpkin-fritters', 'cilbir-eggs-yogurt', 'savory-oats-egg-cheese', 'baked-oats-apple-cranberry', 'curd-herb-flatbread', 'ricotta-pear-toast', 'mushroom-toast-poached',
  'omelette-spinach-feta-wrap', 'oat-banana-bread', 'cocoa-oats-banana', 'couscous-apricot-porridge', 'cheesy-polenta-egg', 'curd-radish-borodinsky', 'green-shakshuka', 'granola-yogurt-berries', 'kefir-pancakes-berries', 'avocado-baked-eggs',
  'croque-monsieur', 'rice-milk-porridge-raisins', 'chinese-tomato-eggs', 'carrot-cake-oats', 'quinoa-egg-avocado', 'chicken-satay-rice', 'beef-bulgogi-rice', 'chicken-tikka-cauliflower', 'lavash-manty-pumpkin', 'chicken-pomegranate-bulgur',
  'turkey-apricot-tagine', 'salmon-spinach-pasta', 'cod-fish-tacos', 'shrimp-saganaki-bulgur', 'chicken-paprikash', 'beef-mushroom-barley-pot', 'kiev-cutlet-oven', 'okonomiyaki-chicken', 'bigos', 'moussaka',
  'tuna-patties-cucumber', 'turkey-burger-batat', 'dal-spinach-rice', 'chicken-enchiladas', 'pork-ramen-egg', 'chicken-pho', 'fish-solyanka', 'chicken-dumpling-soup', 'pollock-meatball-soup', 'perlotto-mushroom-chicken',
  'buckwheat-kupecheski', 'chicken-broccoli-cheese-pasta', 'shrimp-zucchini-lemon-pasta', 'mac-cheese-ham-broccoli', 'potato-gnocchi-tomato', 'lavash-pizza-chicken', 'honey-soy-chicken-buckwheat', 'greek-lemon-chicken', 'turkey-kofta-couscous', 'lula-kebab-lavash',
  'chicken-tabaka-salad', 'cod-spinach-cream-rice', 'mackerel-sauerkraut-apple', 'trout-beet-quinoa', 'salmon-cakes-rice', 'stuffed-squid-rice', 'shrimp-tomato-cream-rice', 'pollock-vegetable-marinade', 'mapo-tofu-rice', 'soy-eggplant-chicken-rice',
  'cashew-chicken-rice', 'pork-mushroom-cream-pasta', 'pork-loin-pumpkin-pomegranate', 'beef-tacos-corn-avocado', 'chickpea-batat-tahini', 'lentil-patties-yogurt', 'lentil-shepherds-pie', 'quinoa-stuffed-peppers', 'apple-cheese-walnut', 'tzatziki-crispbread',
  'liver-pate-borodinsky', 'tuna-stuffed-eggs', 'grain-curd-cranberry-seeds', 'yogurt-mandarin-almond', 'dates-peanut-stuffed', 'kefir-ayran-cucumber', 'beet-hummus-crispbread', 'guacamole-tortilla-chips', 'ricotta-berry-toast', 'cheesecake-cup-berries',
  'no-bake-cocoa-oat-bites', 'ryazhenka-banana-cocoa', 'carrot-apple-raisin-salad', 'borodinsky-cream-cheese-radish', 'fried-adygei-tomato', 'orange-yogurt-almond', 'skyr-pomegranate-seeds', 'herring-borodinsky', 'cucumber-tuna-boats', 'mushroom-walnut-pate',
  'protein-pancakes', 'egg-white-omelette', 'protein-syrniki', 'protein-porridge',
  'curd-frittata', 'turkey-cutlets', 'salmon-bulgur', 'shrimp-pasta', 'squid-rice', 'beef-beans', 'chicken-shawarma', 'tuna-egg-salad',
  'protein-cocoa-cream', 'tuna-sandwich', 'protein-nice-cream', 'mug-curd-cake', 'eggs-hummus', 'protein-peanut-shake', 'grain-curd-toast', 'ricotta-pancakes',
])

export const dishPhoto = (id: string) => (RECIPE_PHOTOS.has(id) ? `/images/recipes/${id}.jpg` : null)

// the plate's colour by kind of dish, so a row of dishes without photos still reads as a row of different dishes
const TINT: Record<string, string> = {
  '🥣': '#e0a458', '🍚': '#d9c9a3', '🍝': '#e8b04a', '🥚': '#f2c94c', '🥛': '#8ec5e8', '🐟': '#5aa9d6', '🍗': '#e58f4a',
  '🥩': '#d4574e', '🥔': '#c9a36a', '🥗': '#6cc070', '🍲': '#e0704a', '🍞': '#d2a45f', '💪': '#b6e04a', '🧀': '#f0c04a',
  '🍎': '#e0584e', '🍌': '#f0d04a', '🍓': '#e0506a', '🥜': '#b98a58', '🥑': '#8cc060',
}

/** The dish's photo, or its food icon on a plate while it has none. `alt` empty: decorative. */
export default function DishPhoto({ id, name, alt = '', className }: { id: string; name: string; alt?: string; className?: string }) {
  const src = dishPhoto(id)
  if (src) return <img className={className} src={src} alt={alt} loading="lazy" />
  const icon = foodIcon(name)
  return (
    <span className={`dish-ph ${className ?? ''}`} style={{ '--ph': TINT[icon] ?? '#9bb38a' } as React.CSSProperties}
      role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
      <img src={emojiSrc(icon)} alt="" draggable={false} />
    </span>
  )
}
