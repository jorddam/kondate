// Suggests the week's dinners: three sets of three, each set from one culinary tradition and each from a different family
// of traditions, chosen so the three dinners are different kinds of dish and together cover protein, grains and vegetables. Works from the planning index; changes nothing.
import type { Group, Id, Plan, PlanIndex, Recipe, Theme } from './types'
import { dupKey } from './queries'

export interface Offer { theme: Theme; recipes: Id[]; groups: Group[]; missing: Group[] }
export const GROUP_NAMES: Record<Group, string> = { protein: 'Protein', grain: 'Grains', veg: 'Vegetables', fruit: 'Fruit', dairy: 'Dairy' }
const CORE: Group[] = ['protein', 'grain', 'veg']
const WANTED: Group[] = ['protein', 'grain', 'veg', 'fruit']
export const SETS = 3, DINNERS = 3

export interface Options { rng?: () => number; today: string; avoidThemes?: string[] }

const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)

export function covered(index: PlanIndex, ids: Id[]): { groups: Group[]; missing: Group[] } {
  const have = new Set<Group>()
  for (const id of ids) for (const g of index.recipes[id]?.g || []) have.add(g)
  return { groups: (Object.keys(GROUP_NAMES) as Group[]).filter(g => have.has(g)), missing: WANTED.filter(g => !have.has(g)) }
}

/** Recipes of a theme that could be offered: in the library, not deleted, and (unless that leaves too few) not eaten lately. */
export function pool(index: PlanIndex, theme: string, live: Map<Id, Recipe>, recent: Set<Id>, taken: Set<Id> = new Set()): Id[] {
  const all = Object.keys(index.recipes).filter(id => index.recipes[id].t.includes(theme) && live.has(id) && !taken.has(id))
  const fresh = all.filter(id => !recent.has(id))
  return fresh.length >= DINNERS ? fresh : all
}

export function suggest(index: PlanIndex, recipes: Recipe[], plans: Plan[], opt: Options): Offer[] {
  const rng = opt.rng ?? Math.random
  const live = new Map(recipes.filter(r => !r.deleted).map(r => [r.id, r]))
  const recent = new Set<Id>()
  for (const p of plans.slice(0, 3)) for (const m of p.meals) recent.add(m)                         // the last three weeks' dinners
  for (const r of live.values()) if (r.lastCooked && daysBetween(r.lastCooked, opt.today) < 21) recent.add(r.id)
  const stale = new Set([...(opt.avoidThemes || []), ...plans.slice(0, 2).map(p => p.theme)])       // themes just seen or just eaten

  // three themes, each from a different family where the library allows it
  const able = index.themes.filter(t => pool(index, t.id, live, recent).length >= DINNERS)
  const picked: Theme[] = []
  const draw = (from: Theme[]) => {
    const w = from.map(t => stale.has(t.id) ? 0.2 : 1), total = w.reduce((a, b) => a + b, 0)
    let x = rng() * total
    for (let i = 0; i < from.length; i++) { x -= w[i]; if (x <= 0) return from[i] }
    return from[from.length - 1]
  }
  while (picked.length < SETS) {
    let left = able.filter(t => !picked.includes(t) && !picked.some(p => p.family === t.family))
    if (!left.length) left = able.filter(t => !picked.includes(t))
    if (!left.length) break
    picked.push(draw(left))
  }

  const taken = new Set<Id>(), offers: Offer[] = []
  for (const theme of picked) {
    const ids = pool(index, theme.id, live, recent, taken)
    if (ids.length < DINNERS) continue
    // Covering the food groups decides which trio wins. Ratings and favorites only make a recipe more likely to be drawn
    // (a five-star favorite about twice as likely as an unrated one), so recipes not yet rated still come up.
    const weight = ids.map(id => { const r = live.get(id)!; return 1 + r.rating * 0.1 + (r.favorite ? 0.5 : 0) }), total = weight.reduce((a, b) => a + b, 0)
    const pick = () => { let x = rng() * total; for (let i = 0; i < ids.length; i++) { x -= weight[i]; if (x <= 0) return ids[i] } return ids[ids.length - 1] }
    let best: Id[] = [], bestScore = -Infinity
    for (let n = 0; n < 250; n++) {
      const trio: Id[] = []
      while (trio.length < DINNERS) { const c = pick(); if (!trio.includes(c)) trio.push(c) }
      const have = new Set<Group>(); let score = rng() * 0.6, withVeg = 0
      for (const id of trio) {
        const g = index.recipes[id].g
        for (const x of g) have.add(x)
        if (g.includes('veg')) withVeg++
      }
      score += CORE.filter(g => have.has(g)).length * 2 + (have.has('fruit') ? 1 : 0) + withVeg * 0.5
      if (new Set(trio.map(id => dupKey(live.get(id)!.name))).size < DINNERS) score -= 5           // two copies of one recipe
      // A set is tied by its cuisine, never by its dish: three pastas or three soups lose to a pasta, a soup and a bake.
      // A plain vegetable main ('veg', or no kind recorded) is unlike anything else, itself included.
      const kinds = new Set(trio.map(id => { const k = index.recipes[id].k; return !k || k === 'veg' ? id : k })).size
      score += (kinds - 1) * 3 - (kinds === 1 ? 6 : 0)
      if (score > bestScore) { bestScore = score; best = trio }
    }
    for (const id of best) taken.add(id)
    offers.push({ theme, recipes: best, ...covered(index, best) })
  }
  return offers
}
