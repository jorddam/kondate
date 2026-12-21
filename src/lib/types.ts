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
}

export type Entity = Recipe
export type EntityType = Entity['type']

/** One change: "set these fields of this record". The id is its timestamp, and decides which change wins. */
export interface Op { id: string; e: EntityType; k: Id; f: Record<string, unknown> }
export type Change = Omit<Op, 'id'>

export const TINTS = ['#e2725b', '#e8954a', '#f2b84b', '#7fb685', '#5fb3a8', '#6ea8d8', '#8d8fe0', '#b48ad6', '#dc8fb4']
