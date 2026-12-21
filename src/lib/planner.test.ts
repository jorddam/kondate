import { describe, expect, it } from 'vitest'
import { blank } from './merge'
import { covered, suggest } from './planner'
import type { Group, Plan, PlanIndex, Recipe } from './types'

// a small library: 5 themes in 4 families, 5 recipes each
const themes = [['korean', 'eastasia'], ['chinese', 'eastasia'], ['texmex', 'latin'], ['italian', 'med'], ['soups', 'soups']]
const recipes: Recipe[] = [], index = { ...blank('index', 'planning-index'), themes: themes.map(([id, family]) => ({ id, family, name: id, blurb: '' })) } as PlanIndex
const cycle: Group[][] = [['protein', 'veg'], ['grain', 'veg'], ['protein', 'grain'], ['veg'], ['grain', 'fruit']]
for (const [t] of themes) for (let i = 0; i < 5; i++) {
  const id = `r-${t}-${i}`
  recipes.push({ ...(blank('recipe', id) as Recipe), name: `${t} dinner ${i}` })
  index.recipes[id] = { t: [t], g: cycle[i] }
}
const seeded = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 }
const today = '2026-12-21'

describe('suggesting the week', () => {
  it('offers three sets of three, from three different families, with no recipe twice', () => {
    for (let s = 1; s <= 40; s++) {
      const offers = suggest(index, recipes, [], { rng: seeded(s), today })
      expect(offers).toHaveLength(3)
      expect(new Set(offers.map(o => o.theme.family)).size).toBe(3)
      const ids = offers.flatMap(o => o.recipes)
      expect(ids).toHaveLength(9); expect(new Set(ids).size).toBe(9)
      for (const o of offers) for (const id of o.recipes) expect(index.recipes[id].t).toContain(o.theme.id)
    }
  })
  it('covers protein, grains and vegetables in every set when the theme allows', () => {
    for (let s = 1; s <= 40; s++) for (const o of suggest(index, recipes, [], { rng: seeded(s), today })) {
      expect(o.groups).toEqual(expect.arrayContaining(['protein', 'grain', 'veg']))
    }
  })
  it('leaves out dinners from recent plans and recipes cooked in the last three weeks', () => {
    const plan = { ...(blank('plan', 'p-1') as Plan), theme: 'texmex', meals: ['r-texmex-0', 'r-texmex-1'], createdAt: 5 }
    const cooked = recipes.map(r => r.id === 'r-italian-2' ? { ...r, lastCooked: '2026-12-10' } : r)
    for (let s = 1; s <= 40; s++) {
      const ids = suggest(index, cooked, [plan], { rng: seeded(s), today }).flatMap(o => o.recipes)
      expect(ids).not.toContain('r-texmex-0'); expect(ids).not.toContain('r-texmex-1'); expect(ids).not.toContain('r-italian-2')
    }
  })
  it('skips deleted recipes and themes with too few dinners left', () => {
    const few = recipes.map(r => r.id.startsWith('r-soups') && r.id !== 'r-soups-0' ? { ...r, deleted: true } : r)
    for (let s = 1; s <= 20; s++) {
      const offers = suggest(index, few, [], { rng: seeded(s), today })
      expect(offers.map(o => o.theme.id)).not.toContain('soups')
      expect(offers).toHaveLength(3)
    }
  })
  it('asking again mostly brings other themes', () => {
    let repeats = 0
    for (let s = 1; s <= 60; s++) {
      const first = suggest(index, recipes, [], { rng: seeded(s), today }).map(o => o.theme.id)
      const again = suggest(index, recipes, [], { rng: seeded(s + 1000), today, avoidThemes: first }).map(o => o.theme.id)
      repeats += again.filter(t => first.includes(t)).length
    }
    expect(repeats / 60).toBeLessThan(2.2)   // with only five themes some overlap is forced; without the nudge it averages higher
  })
  it('says which food groups a set covers and lacks', () => {
    expect(covered(index, ['r-korean-0', 'r-korean-1'])).toEqual({ groups: ['protein', 'grain', 'veg'], missing: ['fruit'] })
  })
})

describe('a set is tied by its cuisine, not its dish', () => {
  it('picks three different kinds of dish even when one kind fills most of the theme', () => {
    const kinds = ['pasta', 'pasta', 'pasta', 'pasta', 'pasta', 'pasta', 'pasta', 'soup', 'bake', 'rice']
    const rs: Recipe[] = [], ix = { ...blank('index', 'planning-index'), themes: [{ id: 'italian', family: 'med', name: 'Italian table', blurb: '' }] } as PlanIndex
    kinds.forEach((k, i) => { const id = `r-it-${i}`; rs.push({ ...(blank('recipe', id) as Recipe), name: `dish ${i}` }); ix.recipes[id] = { t: ['italian'], g: ['protein', 'grain', 'veg'], k } })
    for (let s = 1; s <= 40; s++) {
      const [o] = suggest(ix, rs, [], { rng: seeded(s), today })
      expect(new Set(o.recipes.map(id => ix.recipes[id].k)).size).toBe(3)
    }
  })
})
