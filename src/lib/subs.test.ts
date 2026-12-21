import { describe, expect, it } from 'vitest'
import { blank } from './merge'
import { buildList } from './shopping'
import { batchText, earlier, expand, nextChoice, planSubs, usedIn } from './subs'
import type { PantryItem, Plan, Recipe, Use } from './types'

const recipe = (id: string, name: string, ingredients: string[], uses: Use[] = []) => ({ ...(blank('recipe', id) as Recipe), name, ingredients, uses })
const kombu = recipe('r-kombu', 'Toasted Kombu Dashi', ['10 g kombu', '500 ml cold water'])
const mush = recipe('r-mush', 'Mushroom Dashi', ['10 g kombu', '15 g dried shiitake mushrooms', '500 ml cold water'])
const roux = recipe('r-roux', 'Japanese Curry Roux', ['3 tablespoons coconut oil', '1 small onion, finely diced', '2 tablespoons curry powder'])
const tsuyu = recipe('r-tsuyu', 'Vegan Tsuyu', ['400 ml dashi (any kind)', '6 tablespoons soy sauce'], [{ line: '400 ml dashi (any kind)', ids: ['r-kombu', 'r-mush'], n: 1 }])
const ginger = recipe('r-ginger', 'Red Pickled Ginger', ['200 g fresh root ginger', '100 ml rice vinegar'])
const ramen = recipe('r-ramen', 'Curry Ramen', ['1.2 litres dashi (any kind)', '200 g Japanese Curry Roux', 'about 60 g red pickled ginger', '4 portions ramen noodles'], [
  { line: '1.2 litres dashi (any kind)', ids: ['r-kombu', 'r-mush'], n: 3 }, { line: '200 g Japanese Curry Roux', ids: ['r-roux'], n: 1 }, { line: 'about 60 g red pickled ginger', ids: ['r-ginger'], opt: true }])
const soba = recipe('r-soba', 'Chilled Soba with Tsuyu', ['4 portions soba noodles', '1 x recipe quantity Vegan Tsuyu'], [{ line: '1 x recipe quantity Vegan Tsuyu', ids: ['r-tsuyu'], n: 1 }])
const all = [kombu, mush, roux, tsuyu, ginger, ramen, soba], byId = new Map(all.map(r => [r.id, r]))
const plan = (id: string, createdAt: number, subs: Plan['subs']) => ({ ...(blank('plan', id) as Plan), createdAt, subs })
const names = (x: { recipe: Recipe }[]) => x.map(s => s.recipe.name)

describe('recipes that the dinners call for', () => {
  it('are made as well as the dinners, following calls inside them, with batches added up', () => {
    const e = expand([ramen, soba], byId)
    expect(names(e.subs.filter(s => s.on))).toEqual(['Toasted Kombu Dashi', 'Japanese Curry Roux', 'Vegan Tsuyu'])
    expect(e.subs.find(s => s.key === 'r-kombu')!.batches).toBe(4)          // 3 for the ramen, 1 inside the tsuyu
    expect(e.subs.find(s => s.key === 'r-kombu')!.calls.map(c => c.from)).toEqual(['Curry Ramen', 'Vegan Tsuyu'])
    expect(e.cook.map(r => r.id)).toEqual(['r-ramen', 'r-kombu', 'r-roux', 'r-soba', 'r-tsuyu'])
  })
  it('leaves an optional one off until asked, and a line whose recipe is gone is ignored', () => {
    const e = expand([ramen], byId)
    expect(e.subs.find(s => s.key === 'r-ginger')).toMatchObject({ on: false, why: 'optional' })
    expect(names(expand([ramen], byId, { choice: { 'r-ginger': 'r-ginger' } }).subs.filter(s => s.on))).toContain('Red Pickled Ginger')
    const gone = new Map(byId); gone.set('r-roux', { ...roux, deleted: true })
    expect(expand([ramen], gone).subs.map(s => s.key)).not.toContain('r-roux')
  })
  it('follows the cook: not making it, or another recipe for the same need', () => {
    const off = expand([ramen, soba], byId, { choice: { 'r-kombu': '' } })
    expect(off.subs.find(s => s.key === 'r-kombu')!.on).toBe(false)
    expect(off.cook.map(r => r.id)).not.toContain('r-kombu')
    const other = expand([ramen], byId, { choice: { 'r-kombu': 'r-mush' } }).subs.find(s => s.key === 'r-kombu')!
    expect(other.recipe.name).toBe('Mushroom Dashi'); expect(other.alts.map(a => a.id)).toEqual(['r-kombu'])
    expect(nextChoice(other)).toBe('r-kombu')
    expect(nextChoice(expand([ramen], byId).subs.find(s => s.key === 'r-kombu')!)).toBe('r-mush')
  })
  it('remembers the last answer from an earlier week, and takes the pantry as already made', () => {
    const plans = [plan('p1', 1, { 'r-roux': '' }), plan('p2', 2, {}), plan('p3', 3, {})]
    expect(earlier(plans, 'p3')('r-roux')).toBe(''); expect(earlier(plans, 'p3')('r-kombu')).toBeUndefined()
    const pantry = [{ ...(blank('pantry', 'k-vegan-tsuyu') as PantryItem), name: 'Vegan tsuyu' }]
    const e = planSubs([ramen, soba], byId, plans[2], plans, pantry)
    expect(e.subs.find(s => s.key === 'r-roux')).toMatchObject({ on: false, why: 'before' })
    expect(e.subs.find(s => s.key === 'r-tsuyu')).toMatchObject({ on: false, why: 'pantry' })
    expect(planSubs([ramen], byId, plan('p4', 4, { 'r-roux': 'r-roux' }), plans, []).subs.find(s => s.key === 'r-roux')!.on).toBe(true)
  })
  it('puts their ingredients on the shopping list in place of the line that asks for them', () => {
    const e = expand([ramen], byId)
    const keys = buildList(e.cook, [], undefined, e.skip).map(i => i.key)
    expect(keys).toContain('kombu'); expect(keys).toContain('curry powder')
    expect(keys.some(k => k.includes('dashi') || k.includes('roux'))).toBe(false)
    expect(keys.some(k => k.includes('pickled ginger'))).toBe(true)        // not being made, so it is bought
    const bought = expand([ramen], byId, { choice: { 'r-roux': '' } })
    expect(buildList(bought.cook, [], undefined, bought.skip).some(i => i.key.includes('roux'))).toBe(true)
  })
  it('knows which recipes use one, and words batches', () => {
    expect(usedIn('r-kombu', all).map(r => r.name)).toEqual(['Vegan Tsuyu', 'Curry Ramen'])
    expect([batchText(0), batchText(1), batchText(3), batchText(3.5), batchText(0.5)]).toEqual(['', '1 batch', '3 batches', '3½ batches', '½ batch'])
  })
})
