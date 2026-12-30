// The shopping list is worked out, never stored: the ingredient lines of the dinners still to cook, gathered by what
// they name, minus what the pantry holds. Only the cook's decisions are saved (the ShopList record).
// Reading a line is deliberately rough: it only has to put "2 garlic cloves, minced" and "garlic" on one row.
// Claude reads the same records from the data repository and does the careful part (sizes, brands) when filling a cart.
import type { Id, PantryItem, Recipe, ShopList, Store } from './types'
import { STORES } from './types'
import { isHeading, norm } from './queries'

const UNITS = new Set(('cup cups tablespoon tablespoons tbsp tbsps tbs teaspoon teaspoons tsp tsps ounce ounces oz pound pounds lb lbs gram grams kg ml liter liters litre litres quart quarts pint pints ' +
  'can cans jar jars package packages pkg packet packets bunch bunches sprig sprigs pinch pinches dash piece pieces inch inches block blocks head heads stalk stalks slice slices handful handfuls stick sticks ' +
  'bag bags box container bottle ear ears knob sheet sheets strip strips drop drops splash tin tins cm mm g l c clove cloves portion portions spoonful spoonfuls').split(' '))
const LEAD = new Set('of a an the about approximately up to plus or and each x one two three four five six half few several couple amount healthy twist twists sprinkle sprinkling drizzle squeeze'.split(' '))
const PLAIN = new Set(('heaping scant generous level large medium small big extra fresh freshly finely thinly roughly coarsely chopped diced sliced minced grated shredded peeled trimmed halved quartered crushed ' +
  'ripe raw organic fine sea kosher flaky coarse extra-virgin virgin unsalted packed lightly firmly loosely thin thick cold warm hot lukewarm store-bought homemade plain unsweetened low-sodium reduced-sodium ' +
  'full-fat cooked drained rinsed canned frozen medium-size good-quality cubed torn pitted seeded cored stemmed shelled softened melted very well steamed toasted regular squeezed flat-leaf uncooked').split(' '))
const AFTER = /\b(for (serving|garnish|garnishing|frying|deep-frying|drizzling|sprinkling|dusting|the pan|greasing|brushing|squeezing|topping|finishing|cooking)|to (serve|taste|garnish|finish)|as needed|plus (more|extra)|divided|optional|cut into|at room temperature)\b.*$/
const SAME: Record<string, string> = { 'garlic clove': 'garlic', 'clove garlic': 'garlic', 'green onion': 'scallion', 'ground black pepper': 'black pepper', 'ground pepper': 'black pepper', pepper: 'black pepper',
  'black peppercorn': 'black pepper', 'lemon juice': 'lemon', 'lime juice': 'lime', 'lemon zest': 'lemon', 'lime zest': 'lime',
  'egg yolk': 'egg', 'egg white': 'egg', 'yellow onion': 'onion', 'white onion': 'onion', 'brown onion': 'onion', 'spring onion': 'scallion', 'vegetable stock': 'vegetable broth', 'celery stalk': 'celery', 'thyme sprig': 'thyme',
  // spice-rack wordings: one jar, several names. Only where the two are the same thing in the kitchen ("chilli powder" is not "chili powder").
  'red-pepper flake': 'red pepper flake', 'chile flake': 'red pepper flake', 'chili flake': 'red pepper flake', 'chilli flake': 'red pepper flake', 'red chile flake': 'red pepper flake', 'red chili flake': 'red pepper flake', 'red chilli flake': 'red pepper flake',
  'sweet paprika': 'paprika', nutmeg: 'ground nutmeg', cinnamon: 'ground cinnamon', allspice: 'ground allspice', cumin: 'ground cumin', 'coriander powder': 'ground coriander', 'ground cayenne': 'cayenne pepper',
  'granulated garlic': 'garlic powder', 'dry mustard': 'mustard powder', 'ground mustard': 'mustard powder', 'ground chipotle': 'chipotle powder', aniseed: 'anise seed', 'ginger powder': 'ground ginger',
  'shaoxing rice wine': 'shaoxing wine', 'chinkiang vinegar': 'black vinegar', 'rice wine vinegar': 'rice vinegar', 'runny honey': 'honey', 'any color quinoa': 'quinoa', 'white quinoa': 'quinoa', 'dry quinoa': 'quinoa' }
const KINDS = new Set('purple green red yellow white brown black orange vegan regular light dark sweet hot mild smooth crunchy salted roasted dried ground whole all-purpose cherry grape gluten-free whole-wheat baby fresh'.split(' '))
const NOT_BOUGHT = new Set(['water', 'ice', 'ice water', 'boiling water', 'ice cube', 'tap water', 'filtered water'])
const NUMBER = /^[\d¼½¾⅓⅔⅛⅜⅝⅞.,/×x–—-]+(-?(inch|inches|ounce|oz|pound|lb|cm|mm|g|ml))?$/

const single = (w: string) => /ies$/.test(w) && w.length > 4 ? w.slice(0, -3) + 'y' : /(to|ato)es$/.test(w) ? w.slice(0, -2) : /s$/.test(w) && !/(ss|us|is)$/.test(w) && w.length > 3 ? w.slice(0, -1) : w
/** The words of a name in the form two spellings of one thing share: "Tomatoes" and "tomato" both give "tomato". */
const plainKey = (name: string) => norm(name).replace(/[^\p{L}\p{N}\s-]+/gu, ' ').split(/\s+/).filter(Boolean).map(single).join(' ')
const keyOf2 = (name: string) => plainKey(name).replace(/^(cilantro|parsley|basil|mint|sage|dill|oregano|coriander|spinach|kale|thyme|rosemary|tarragon) leave$/, '$1')
export function keyOf(name: string): string { const k = keyOf2(name); return SAME[k] ?? k }
/** What one ingredient line asks for: its name as written, and the key it is gathered under. Null for headings and water. */
export function readLine(line: string): { name: string; key: string }[] {
  if (!line.trim() || isHeading(line)) return []
  let t = line.replace(/\([^)]*\)/g, ' ').replace(/\(.*$/, ' ').replace(/\s+/g, ' ').trim()
  t = t.replace(/^(the )?(juice|zest|finely grated zest|grated zest)( and (juice|zest))? (of|from) /i, '')
  t = t.replace(/^optional[\w ]*:\s*/i, '').split(/,|;| - | — /)[0].replace(AFTER, '')
  // "purple or green cabbage": the first choice is only a describing word, so it borrows the thing from the second
  const [first, second] = t.split(/ or | and\/or /i)
  t = (second && KINDS.has(first.trim().split(' ').pop()!.toLowerCase()) ? first + ' ' + second.trim().split(' ').pop() : first).trim()
  const words = t.split(' ').filter(Boolean)
  let i = 0
  while (i < words.length - 1 && (NUMBER.test(words[i]) || UNITS.has(words[i].toLowerCase().replace(/\.$/, '')) || LEAD.has(words[i].toLowerCase()) || PLAIN.has(words[i].toLowerCase()))) i++
  const rest = words.slice(i).filter(w => !PLAIN.has(w.toLowerCase()) && !NUMBER.test(w))
  const name = rest.join(' ').replace(/[.:*]+$/, '').trim()
  if (!name) return []
  const both = /^(?:[\w-]+ )*salt and (?:ground )?(white )?(?:black )?pepper\b/i.exec(name)
  if (both) { const p = both[1] ? 'white pepper' : 'black pepper'; return [{ name: 'salt', key: 'salt' }, { name: p, key: p }] }
  const key = keyOf(name)
  // where two wordings are known to be one thing ("garlic cloves", "garlic"), the row is named by the plain one
  return !key || NOT_BOUGHT.has(key) ? [] : [{ name: key !== plainKey(name) ? key : name, key }]
}

export interface ShopItem {
  key: string
  name: string
  lines: { recipe: Id; from: string; line: string }[]   // empty for something typed in, or a pantry item that ran out
  state: 'need' | 'have'
  why: '' | 'pantry' | 'ticked' | 'out' | 'low' | 'extra'   // pantry: the pantry holds it; ticked: marked "have it" for this shop; low: no recipe asks, but the pantry is running low
  pantry: Id | null                                     // the pantry item it matched
  got: boolean
  low: boolean                                          // the pantry holds it, but it is running low
}
/** A pantry item covers a line that names it exactly, or names it with more words in front: "olive oil" covers "light olive oil". */
export const covers = (pantry: string, item: string) => pantry === item || (pantry.includes(' ') && item.endsWith(' ' + pantry))

/** `skip` names lines to leave out: those a recipe made this week replaces (the dashi line, when the dashi is being made). */
export function buildList(meals: Recipe[], pantry: PantryItem[], list: ShopList | undefined, skip?: Map<string, Set<string>>): ShopItem[] {
  const have = new Set(list?.have ?? []), need = new Set(list?.need ?? []), got = new Set(list?.got ?? [])
  const stock = pantry.map(p => ({ p, key: keyOf(p.name) }))
  const items = new Map<string, ShopItem>()
  for (const r of meals) for (const line of r.ingredients) if (!skip?.get(r.id)?.has(line)) for (const { name, key } of readLine(line)) {
    let it = items.get(key)
    if (!it) { it = { key, name, lines: [], state: 'need', why: '', pantry: null, got: got.has(key), low: false }; items.set(key, it) }
    it.lines.push({ recipe: r.id, from: r.name, line })
  }
  for (const it of items.values()) {
    const hit = stock.find(s => covers(s.key, it.key))
    if (hit) { it.pantry = hit.p.id; it.low = !!hit.p.low && !hit.p.out }
    if (hit?.p.out) it.why = 'out'
    else if (have.has(it.key)) { it.state = 'have'; it.why = 'ticked' }
    // a ticked row stays where it is: ticking puts a run-out item back in stock, and it must not jump to "already have"
    else if (hit && !need.has(it.key) && !it.got) { it.state = 'have'; it.why = 'pantry' }
  }
  // pantry items no recipe asks for this week: on the list when run out, offered when running low
  const matched = new Set([...items.values()].map(it => it.pantry))
  for (const s of stock) if (!matched.has(s.p.id) && !items.has(s.key)) {
    const low = !!s.p.low && !s.p.out, ticked = got.has(s.key)
    if (!s.p.out && !low && !ticked) continue
    const buy = s.p.out || ticked || need.has(s.key)
    items.set(s.key, { key: s.key, name: s.p.name, lines: [], state: buy ? 'need' : 'have', why: s.p.out ? 'out' : low ? 'low' : '', pantry: s.p.id, got: ticked, low })
  }
  for (const x of list?.extra ?? []) { const key = 'x:' + x; items.set(key, { key, name: x, lines: [], state: 'need', why: 'extra', pantry: null, got: got.has(key), low: false }) }
  return [...items.values()].sort((a, b) => norm(a.name).localeCompare(norm(b.name)))
}

/** The pantry items a recipe's lines name and the kitchen still holds: what cooking it may have used up. */
export function usedFrom(r: Recipe, pantry: PantryItem[]): PantryItem[] {
  const keys = new Set(r.ingredients.flatMap(line => readLine(line).map(x => x.key)))
  return pantry.filter(p => !p.out && [...keys].some(k => covers(keyOf(p.name), k)))
}

/** What the library calls for most often and the pantry does not hold yet: a quick way to fill the pantry. */
export function staples(recipes: Recipe[], pantry: PantryItem[], count = 36): { name: string; uses: number }[] {
  const stock = pantry.map(p => keyOf(p.name)), seen = new Map<string, { name: string; uses: number }>()
  for (const r of recipes) {
    const mine = new Set<string>()
    for (const line of r.ingredients) for (const { name, key } of readLine(line)) {
      if (mine.has(key)) continue; mine.add(key)
      const s = seen.get(key); if (s) s.uses++; else seen.set(key, { name: name.toLowerCase(), uses: 1 })
    }
  }
  return [...seen].filter(([k]) => !stock.some(p => covers(p, k))).map(([, v]) => v).sort((a, b) => b.uses - a.uses).slice(0, count)
}

/** The list as plain text, for a notes app or a message to Claude: grouped by store when stores are given. */
export function asText(items: ShopItem[], stores?: Record<string, Store>): string {
  const row = (i: ShopItem) => '- ' + i.name + (i.lines.length ? ' (' + i.lines.map(l => l.line).join('; ') + ')' : '')
  const open = items.filter(i => i.state === 'need' && !i.got)
  if (!stores) return open.map(row).join('\n')
  return STORES.filter(s => s.id !== 'skip').map(s => ({ s, rows: open.filter(i => storeOf(i.key, stores) === s.id) })).filter(g => g.rows.length)
    .map(g => g.s.name + ':\n' + g.rows.map(row).join('\n')).join('\n\n')
}
export const storeOf = (key: string, stores: Record<string, Store>): Store => stores[key] ?? 'walmart'
