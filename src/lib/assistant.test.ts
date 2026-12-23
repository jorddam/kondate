import { describe, expect, it } from 'vitest'
import { readReply, AiError } from './ai'
import { coverage, pantryText, pickText, readPantry, readPicks, readRecipe, shelf } from './assistant'
import type { PantryItem, PlanIndex, Recipe } from './types'

const item = (name: string, out = false): PantryItem => ({ id: 'k-' + name.replace(/\s+/g, '-'), type: 'pantry', deleted: false, _t: {}, name, out, createdAt: 0 })
const recipe = (id: string, name: string, ingredients: string[], tags = ['Dinner']): Recipe => ({
  id, type: 'recipe', deleted: false, _t: {}, name, description: '', servings: 2, yieldNote: '', servingsEstimated: false, prepMin: null, cookMin: null, otherMin: null,
  tags, ingredients, steps: ['Cook.'], notes: '', source: '', rating: 0, favorite: false, cookCount: 0, lastCooked: null, image: '', images: [], video: '', nutrition: '', createdAt: 0,
})
const pantry = [item('olive oil'), item('garlic'), item('soy sauce', true), item('rice')]

describe('readReply', () => {
  it('takes the tool call', () => { expect(readReply({ content: [{ type: 'thinking' }, { type: 'tool_use', name: 't', input: { a: 1 } }] }, 't')).toEqual({ a: 1 }) })
  it('falls back to JSON written as text', () => { expect(readReply({ content: [{ type: 'text', text: 'Here: {"a": 2} done' }] }, 't')).toEqual({ a: 2 }) })
  it('says so when there is nothing to read', () => {
    expect(() => readReply({ content: [{ type: 'text', text: 'I cannot help with that.' }] }, 't')).toThrow(AiError)
    expect(() => readReply({ content: [], stop_reason: 'max_tokens' }, 't')).toThrow(/cut off/)
  })
})

describe('readPantry', () => {
  it('adds only what the pantry lacks, once, sure ones first', () => {
    const p = readPantry({ seen: [{ name: 'Garlic', sure: true }, { name: 'miso paste', sure: false }, { name: 'eggs', sure: true }, { name: 'Eggs', sure: true }, { name: 'extra virgin olive oil', sure: true }], back: [], out: [], note: '' }, pantry)
    expect(p.add).toEqual([{ name: 'eggs', sure: true }, { name: 'miso paste', sure: false }])
  })
  it('puts a run-out item that is seen again under back, not add', () => {
    const p = readPantry({ seen: [{ name: 'soy sauce', sure: true }], back: [], out: [], note: '' }, pantry)
    expect(p.add).toEqual([]); expect(p.back.map(x => x.name)).toEqual(['soy sauce'])
  })
  it('marks only real items, and never one both back and out', () => {
    const p = readPantry({ seen: [], back: ['soy sauce', 'unicorn'], out: ['rice', 'soy sauce', 'saffron'], note: ' label blurred ' }, pantry)
    expect(p.back.map(x => x.name)).toEqual(['soy sauce']); expect(p.out.map(x => x.name)).toEqual(['rice']); expect(p.note).toBe('label blurred')
  })
  it('survives a malformed answer', () => { expect(readPantry(null, pantry)).toEqual({ add: [], back: [], out: [], note: '' }); expect(readPantry({ seen: 'eggs', back: 3 }, pantry).add).toEqual([]) })
  it('tells the model what is in stock and what ran out', () => { const t = pantryText(pantry, 'spice shelf'); expect(t).toContain('In stock in the pantry list now: olive oil, garlic, rice'); expect(t).toContain('Marked as run out: soy sauce'); expect(t).toContain('The cook says: spice shelf') })
})

describe('choosing from the library', () => {
  const lib = [
    recipe('r-a', 'Garlic Rice', ['2 cloves garlic', '1 cup rice', '1 tbsp olive oil']),
    recipe('r-b', 'Miso Soup', ['2 tbsp white miso', '1 block tofu', '2 tbsp soy sauce']),
    recipe('r-c', 'Tahini Sauce', ['3 tbsp tahini'], ['Condiments and Sauces']),
  ]
  const index = { recipes: { 'r-b': { t: ['japanese'], g: [], k: 'soup' } } } as unknown as PlanIndex
  it('counts what the pantry covers; a run-out item does not count', () => {
    expect(coverage(lib[0], pantry)).toEqual({ have: 3, total: 3, missing: [] })
    expect(coverage(lib[1], pantry).have).toBe(0); expect(coverage(lib[1], pantry).missing).toContain('soy sauce')
  })
  it('numbers the lines and keeps dinners only when asked', () => {
    const s = shelf(lib, pantry, index, true)
    expect(s.lines).toEqual(['1|Garlic Rice||Dinner|3/3', '2|Miso Soup|japanese soup|Dinner|0/3']); expect(s.ids).toEqual(['r-a', 'r-b'])
    expect(shelf(lib, pantry, null, false).ids).toEqual(['r-a', 'r-b', 'r-c'])
    const untagged = recipe('r-d', 'Bibimbap', ['rice'], ['Korean'])
    expect(shelf([...lib, untagged], pantry, { recipes: { 'r-d': { t: ['korean'], g: [], k: 'rice' } } } as unknown as PlanIndex, true).ids).toEqual(['r-d', 'r-a', 'r-b'])
    expect(pickText(s, pantry, '')).toContain('The library (2 recipes)')
  })
  it('keeps only picks that point at a real line, once each, five at most', () => {
    const s = shelf(lib, pantry, index, false)
    const r = readPicks({ picks: [{ n: 2, why: 'warm' }, { n: 2, why: 'again' }, { n: 9, why: 'made up' }, { n: 0 }, { n: 'x' }, { n: 1.5 }, { n: 1, why: 'x' }], note: '' }, s)
    expect(r.picks.map(p => p.id)).toEqual(['r-b', 'r-a']); expect(r.picks[0].why).toBe('warm'); expect(r.picks[1].cover.have).toBe(3)
    expect(readPicks({ picks: [1, 2, 3, 1, 2, 3].map(n => ({ n, why: '' })).concat([{ n: 1, why: '' }]) }, s).picks.length).toBe(3)
    expect(readPicks(undefined, s)).toEqual({ picks: [], note: '' })
  })
})

describe('readRecipe', () => {
  it('keeps the fields, drops step numbers, and never marks servings as estimated', () => {
    const r = readRecipe({ found: true, name: ' Dal ', servings: 4, prepMin: 10, cookMin: '25', otherMin: null, ingredients: ['200 g red lentils', ' ', 'Tarka:', '1 tsp cumin seeds'], steps: ['1. Rinse the lentils.', 'Step 2: Simmer 25 minutes.'], notes: 'Keeps 3 days.', source: 'Fresh India' })!
    expect(r.name).toBe('Dal'); expect(r.servings).toBe(4); expect(r.cookMin).toBe(25); expect(r.otherMin).toBeNull(); expect(r.servingsEstimated).toBe(false)
    expect(r.ingredients).toEqual(['200 g red lentils', 'Tarka:', '1 tsp cumin seeds']); expect(r.steps).toEqual(['Rinse the lentils.', 'Simmer 25 minutes.'])
  })
  it('gives nothing when there is no recipe', () => {
    expect(readRecipe({ found: false, name: 'x', ingredients: ['a'], steps: ['b'] })).toBeNull()
    expect(readRecipe({ found: true, name: '', ingredients: ['a'], steps: [] })).toBeNull()
    expect(readRecipe({ found: true, name: 'Soup', ingredients: [], steps: [] })).toBeNull(); expect(readRecipe('nope')).toBeNull()
  })
  it('leaves unknown numbers empty', () => { const r = readRecipe({ name: 'Soup', ingredients: ['water'], steps: [], servings: 0, prepMin: -5 })!; expect(r.servings).toBeNull(); expect(r.prepMin).toBeNull() })
})
