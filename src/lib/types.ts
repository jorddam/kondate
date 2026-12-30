// The records the app keeps. Every record has an id, a type, and `_t`: for each field, the stamp of the change that last set it.
export type Id = string

export interface Recipe {
  id: Id
  type: 'recipe'
  deleted: boolean
  _t: Record<string, string>
  name: string
  description: string
  servings: number | null       // null: no number is known (a sauce, a loaf, a pickle)
  yieldNote: string             // what the number counts when it is not plain servings: "tacos", "about 4 cups"
  servingsEstimated: boolean    // true when the number was worked out from the ingredients, not written in the recipe
  prepMin: number | null
  cookMin: number | null
  otherMin: number | null
  tags: string[]
  ingredients: string[]         // one line each; a line ending in ":" (or written in capitals) is a heading inside the list
  steps: string[]
  notes: string
  source: string
  rating: number                // 0 = not rated, else 1 to 5
  favorite: boolean
  cookCount: number
  lastCooked: string | null     // local "YYYY-MM-DD"
  image: string
  images: string[]
  video: string
  nutrition: string
  createdAt: number
  uses?: Use[]                  // ingredient lines that call for another recipe in the library; absent on recipes that call for none
}
/** One ingredient line that calls for another recipe ("200 g Japanese Curry Roux", "dashi (any kind)").
 *  `ids` are the recipes that fill it, the usual one first. `opt`: the line only offers the recipe as an alternative to
 *  something bought ("agave syrup or Wildflower Cider Syrup"), so a week does not plan to make it unless asked.
 *  `n`: how many batches of the first recipe the line needs, where the book's amounts say. */
export interface Use { line: string; ids: Id[]; opt?: boolean; n?: number }

export type Group = 'protein' | 'grain' | 'veg' | 'fruit' | 'dairy'
/** A dinner theme. Sets offered together come from different families, so a week's three choices feel unlike each other. */
export interface Theme { id: string; name: string; family: string; blurb: string }
/** Planning data Claude keeps beside the recipes (never inside them): which recipes are dinners, their themes and food groups. */
export interface PlanIndex {
  id: Id; type: 'index'; deleted: boolean; _t: Record<string, string>
  themes: Theme[]
  recipes: Record<Id, { t: string[]; g: Group[]; k?: string }>   // themes (culinary traditions), food groups, and the kind of dish: soup, pasta, curry…
  updatedAt: number
}
export interface PlanSet { theme: string; name: string; recipes: Id[] }
/** A chosen set of dinners. Only a chosen set is saved; sets that were offered and passed over are kept inside it for the record. */
export interface Plan {
  id: Id; type: 'plan'; deleted: boolean; _t: Record<string, string>
  createdAt: number
  theme: string               // theme id
  name: string                // theme name at the time, so old plans still read well if themes change
  meals: Id[]
  cooked: Id[]
  offered: PlanSet[]
  done: boolean
  subs?: Record<Id, Id | ''>  // the cook's say on a recipe the dinners call for, by its usual recipe: another recipe to make instead, or '' for not making it
}
export const INDEX_ID = 'planning-index'

/** Something kept in the kitchen. A recipe line that names it stays off the shopping list, unless it has run out.
 *  `low` is the step before that: still counted as in stock, but the shopping list asks whether to buy more. No amounts are kept. */
export interface PantryItem { id: Id; type: 'pantry'; deleted: boolean; _t: Record<string, string>; name: string; out: boolean; low?: boolean; createdAt: number }
export type Stock = 'in' | 'low' | 'out'
export const stockOf = (p: PantryItem): Stock => (p.out ? 'out' : p.low ? 'low' : 'in')
/** The cook's decisions about one shopping list. The lines themselves are worked out from the plan's recipes each time.
 *  Items are named by their key (see `keyOf` in shopping.ts), which reads as plain words: "olive oil". */
export interface ShopList {
  id: Id; type: 'list'; deleted: boolean; _t: Record<string, string>
  plan: Id | null             // the plan it belongs to; null for the list kept while no week is planned
  have: Id[]                  // keys ticked "have it" for this shop only
  need: Id[]                  // keys the pantry holds but the cook wants bought anyway
  extra: string[]             // things typed in that no recipe asks for
  was?: Record<string, 'low' | 'out'>   // what the pantry said before a tick put the item back in stock, so unticking can undo it
  got: Id[]                   // keys (or "x:" + an extra) already bought or in the cart
  updatedAt: number
}
export const OPEN_LIST = 'l-open'

/** Where each thing is bought, remembered between weeks. Walmart is the usual store, so only the exceptions are kept:
 *  a key (as on the shopping list) → another store, or 'skip' for something never bought through a cart. */
export type Store = 'walmart' | 'kroger' | 'saraga' | 'skip'
export const STORES: { id: Store; name: string }[] = [{ id: 'walmart', name: 'Walmart' }, { id: 'kroger', name: 'Kroger' }, { id: 'saraga', name: 'Saraga' }, { id: 'skip', name: 'Not buying' }]
export interface StoreMap { id: Id; type: 'stores'; deleted: boolean; _t: Record<string, string>; where: Record<string, Store>; updatedAt: number }
export const STORES_ID = 'shop-stores'

export type Entity = Recipe | PlanIndex | Plan | PantryItem | ShopList | StoreMap
export type EntityType = Entity['type']

/** One change: "set these fields of this record". The id is its timestamp, and decides which change wins. */
export interface Op { id: string; e: EntityType; k: Id; f: Record<string, unknown> }
export type Change = Omit<Op, 'id'>

export const TINTS = ['#e2725b', '#e8954a', '#f2b84b', '#7fb685', '#5fb3a8', '#6ea8d8', '#8d8fe0', '#b48ad6', '#dc8fb4']
