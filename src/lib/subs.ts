// Recipes that other recipes call for: dashi for a ramen, curry roux for a katsu curry. A week's plan makes them as well
// as its three dinners. Nothing here is stored except the cook's choices (`Plan.subs`); the rest is worked out each time.
import { covers, keyOf } from './shopping'
import type { Id, PantryItem, Plan, Recipe, Use } from './types'

export interface Call { parent: Id; from: string; line: string; n?: number }
export interface Sub {
  key: Id               // the usual recipe for this need; choices are remembered under it
  recipe: Recipe        // the recipe that will be made (or would be, when `on` is false)
  on: boolean           // false: bought, skipped or already in the pantry, so the calling lines stay on the shopping list
  why: '' | 'choice' | 'optional' | 'pantry' | 'before'
  alts: Recipe[]        // other recipes in the library that fill the same need
  calls: Call[]         // the lines that ask for it
  batches: number       // batches of the usual recipe the lines add up to; 0 when the amounts do not say
}
export interface Expanded { subs: Sub[]; cook: Recipe[]; skip: Map<Id, Set<string>> }

export const usesOf = (r: Recipe | undefined): Use[] => r?.uses ?? []

/** What the cook chose for this need in an earlier plan, newest first: someone who buys their kimchi is not asked every week. */
export function earlier(plans: Plan[], current: Id | null): (key: Id) => Id | '' | undefined {
  const older = plans.filter(p => p.id !== current).sort((a, b) => b.createdAt - a.createdAt)
  return key => { for (const p of older) if (p.subs && key in p.subs) return p.subs[key]; return undefined }
}

/** Works out which recipes a set of dinners calls for, following calls inside those recipes too.
 *  `cook` is every recipe whose ingredients are needed (dinners first); `skip` names the lines a made recipe replaces. */
export function expand(meals: Recipe[], byId: Map<Id, Recipe>, opt: { choice?: Record<Id, Id | ''>; before?: (key: Id) => Id | '' | undefined; stocked?: (name: string) => boolean } = {}): Expanded {
  const live = (id: Id) => { const r = byId.get(id); return r && !r.deleted ? r : undefined }
  const subs = new Map<Id, Sub>(), cook: Recipe[] = [], skip = new Map<Id, Set<string>>(), seen = new Set<Id>()
  const visit = (r: Recipe, depth: number) => {
    if (seen.has(r.id)) return
    seen.add(r.id); cook.push(r)
    for (const u of usesOf(r)) {
      if (!r.ingredients.includes(u.line)) continue
      const options = u.ids.map(live).filter((x): x is Recipe => !!x && x.id !== r.id)
      if (!options.length) continue
      const key = options[0].id
      let s = subs.get(key)
      if (!s) {
        const said = opt.choice?.[key], was = opt.before?.(key)
        let on = true, pick = key, why: Sub['why'] = ''
        if (said !== undefined) { on = said !== ''; pick = said || key; why = 'choice' }
        else if (was !== undefined) { on = was !== ''; pick = was || key; why = 'before' }
        else if (opt.stocked?.(options[0].name)) { on = false; why = 'pantry' }
        else if (u.opt) { on = false; why = 'optional' }
        s = { key, recipe: live(pick) ?? options[0], on, why, alts: [], calls: [], batches: 0 }
        subs.set(key, s)
      }
      for (const o of options) if (o.id !== s.recipe.id && !s.alts.some(a => a.id === o.id)) s.alts.push(o)
      if (s.recipe.id !== key && !s.alts.some(a => a.id === key)) s.alts.unshift(options[0])
      s.calls.push({ parent: r.id, from: r.name, line: u.line, n: u.n })
      if (u.n) s.batches += u.n
      if (s.on) {
        if (!skip.has(r.id)) skip.set(r.id, new Set())
        skip.get(r.id)!.add(u.line)
        if (depth < 4) visit(s.recipe, depth + 1)
      }
    }
  }
  for (const m of meals) visit(m, 0)
  return { subs: [...subs.values()], cook, skip }
}

/** The choice after "Use another": the next recipe that fills the same need, round and back to the usual one. */
export function nextChoice(s: Sub): Id {
  const ring = [s.key, ...s.alts.map(a => a.id).filter(id => id !== s.key)]
  return ring[(ring.indexOf(s.recipe.id) + 1) % ring.length]
}

/** Recipes that call for this one. */
export function usedIn(id: Id, recipes: Recipe[]): Recipe[] {
  return recipes.filter(r => r.id !== id && usesOf(r).some(u => u.ids.includes(id) && r.ingredients.includes(u.line)))
}

/** Batches are added up exactly and rounded up to the next half only when shown. */
export const batchText = (x: number) => { const n = Math.ceil(x * 2 - 1e-9) / 2; return !x ? '' : `${Number.isInteger(n) ? n : (n > 1 ? Math.floor(n) : '') + '½'} ${n <= 1 ? 'batch' : 'batches'}` }

/** The recipes a plan's dinners call for, with the plan's own choices, earlier weeks' choices and the pantry taken into account. */
export function planSubs(meals: Recipe[], byId: Map<Id, Recipe>, plan: Plan | null, plans: Plan[], pantry: PantryItem[]): Expanded {
  const stock = pantry.filter(p => !p.out).map(p => keyOf(p.name))
  return expand(meals, byId, { choice: plan?.subs ?? {}, before: earlier(plans, plan?.id ?? null), stocked: name => { const k = keyOf(name); return !!k && stock.some(p => covers(p, k)) } })
}
