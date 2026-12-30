import { describe, expect, it } from 'vitest'
import { blank } from './merge'
import { asText, buildList, keyOf, readLine, staples, storeOf, usedFrom } from './shopping'
import type { PantryItem, Recipe, ShopList } from './types'

const recipe = (id: string, name: string, ingredients: string[]) => ({ ...(blank('recipe', id) as Recipe), name, ingredients })
const pantry = (name: string, out = false) => ({ ...(blank('pantry', 'k-' + keyOf(name).replace(/ /g, '-')) as PantryItem), name, out })
const list = (f: Partial<ShopList>) => ({ ...(blank('list', 'l-p') as ShopList), ...f })
const key = (line: string) => readLine(line).map(x => x.key)

describe('reading an ingredient line', () => {
  it('drops amounts, units, preparation and brackets', () => {
    expect(key('1 (15-ounce/425g) can chickpeas, drained')).toEqual(['chickpea'])
    expect(key('2 tablespoons extra-virgin olive oil, plus more for drizzling')).toEqual(['olive oil'])
    expect(key('½ cup (120ml) finely chopped fresh parsley leaves')).toEqual(['parsley'])
    expect(key('1 Yukon gold potato (cut into.5 inch cubes, 1 cup')).toEqual(['yukon gold potato'])
    expect(key('1-inch piece of ginger, grated')).toEqual(['ginger'])
  })
  it('puts different wordings of one thing under one key', () => {
    expect(key('3 garlic cloves, minced')).toEqual(key('Garlic'))
    expect(key('Fine sea salt')).toEqual(['salt'])
    expect(key('Freshly ground black pepper')).toEqual(['black pepper'])
    expect(key('Juice of 1 lemon')).toEqual(key('2 lemons'))
    expect(key('3 tomatoes')).toEqual(key('1 large tomato, diced'))
    expect(key('4 cloves of garlic, crushed')).toEqual(['garlic']); expect(key('15g whole cloves')).toEqual(['whole clove'])
    expect(key('2 brown onions, diced')).toEqual(key('1 onion')); expect(key('4 spring onions (scallions), finely sliced')).toEqual(key('2 green onions'))
    expect(key('4 portions of uncooked ramen noodles')).toEqual(['ramen noodle'])
  })
  it('splits salt and pepper, takes the first of alternatives, and skips headings and water', () => {
    expect(key('Kosher salt and freshly ground black pepper')).toEqual(['salt', 'black pepper'])
    expect(key('1 cup vegetable stock or water')).toEqual(['vegetable broth'])
    expect(key('For the sauce:')).toEqual([])
    expect(key('2 cups (470ml) water')).toEqual([])
    expect(key('Steamed rice, for serving')).toEqual(['rice'])
    expect(key('½ head purple or green cabbage')).toEqual(['purple cabbage'])
    expect(readLine('1 cup cilantro leaves')).toEqual([{ name: 'cilantro', key: 'cilantro' }])
  })
})

describe('the shopping list', () => {
  const meals = [recipe('r-a', 'Soup', ['2 garlic cloves', '1 tablespoon olive oil', '1 can chickpeas', 'Fine sea salt']), recipe('r-b', 'Pasta', ['4 garlic cloves, sliced', '12 ounces penne', 'Salt'])]
  it('gathers the same thing from two dinners on one row', () => {
    const items = buildList(meals, [], undefined)
    expect(items.map(i => i.key)).toEqual(['chickpea', 'garlic', 'olive oil', 'penne', 'salt'])
    expect(items.find(i => i.key === 'garlic')!.lines.map(l => l.from)).toEqual(['Soup', 'Pasta'])
    expect(items.every(i => i.state === 'need')).toBe(true)
  })
  it('leaves out what the pantry holds, unless it ran out or is wanted anyway', () => {
    const stock = [pantry('Salt'), pantry('olive oil'), pantry('Garlic', true)]
    const state = (l?: ShopList) => Object.fromEntries(buildList(meals, stock, l).map(i => [i.key, i.state + ':' + i.why]))
    expect(state()).toMatchObject({ salt: 'have:pantry', 'olive oil': 'have:pantry', garlic: 'need:out', penne: 'need:' })
    expect(state(list({ need: ['salt'], have: ['penne'] }))).toMatchObject({ salt: 'need:', penne: 'have:ticked' })
  })
  it('a pantry item covers a longer name that ends with it, but one word never covers another thing', () => {
    const items = buildList([recipe('r-c', 'X', ['1 red bell pepper', '2 tablespoons light olive oil'])], [pantry('pepper'), pantry('olive oil')], undefined)
    expect(Object.fromEntries(items.map(i => [i.key, i.state]))).toEqual({ 'red bell pepper': 'need', 'light olive oil': 'have' })
  })
  it('adds what was typed in and what ran out with no recipe asking for it', () => {
    const items = buildList([], [pantry('Rice', true), pantry('Cumin')], list({ extra: ['paper towels'], got: ['x:paper towels'] }))
    expect(items.map(i => [i.name, i.why, i.got])).toEqual([['paper towels', 'extra', true], ['Rice', 'out', false]])
    expect(asText(items)).toBe('- Rice')
  })
  it('suggests what the library uses most and the pantry lacks', () => {
    expect(staples(meals, [pantry('salt')], 2)).toEqual([{ name: 'garlic', uses: 2 }, { name: 'olive oil', uses: 1 }])
  })
})

describe('where things are bought', () => {
  it('is Walmart unless told otherwise, and the copied list is grouped by store without what is not bought', () => {
    const items = buildList([recipe('r1', 'Curry', ['2 onions', '10 fresh curry leaves', '1 teaspoon salt', '200g paneer'])], [], undefined)
    const stores = { 'curry leaf': 'saraga', salt: 'skip', [items.find(i => i.name.toLowerCase().includes('curry'))!.key]: 'saraga' } as const
    expect(storeOf('onion', stores)).toBe('walmart')
    const text = asText(items, stores)
    expect(text.indexOf('Walmart:')).toBe(0); expect(text).toContain('Saraga:'); expect(text).not.toContain('Kroger:')
    expect(text.split('Saraga:')[1]).toMatch(/curry/i); expect(text).not.toMatch(/- salt/i)
  })
  it('a low pantry item stays off the list but is flagged, and is bought once he says so', () => {
    const meals = [recipe('r-l', 'Rice bowl', ['1 cup rice', '2 tbsp soy sauce'])]
    const stock = [{ ...pantry('rice'), low: true }, pantry('soy sauce'), { ...pantry('dill'), low: true }, pantry('paprika')]
    const by = (l?: ShopList) => Object.fromEntries(buildList(meals, stock, l).map(i => [i.key, `${i.state}:${i.why}:${i.low}`]))
    expect(by()).toEqual({ rice: 'have:pantry:true', 'soy sauce': 'have:pantry:false', dill: 'have:low:true' })
    expect(by({ ...(blank('list', 'l-x') as ShopList), need: ['rice', 'dill'] })).toMatchObject({ rice: 'need::true', dill: 'need:low:true' })
  })
  it('a ticked row stays on the list after the pantry is back in stock', () => {
    const meals = [recipe('r-l', 'Rice bowl', ['1 cup rice'])], list = { ...(blank('list', 'l-x') as ShopList), got: ['rice', 'dill'] }
    const items = buildList(meals, [pantry('rice'), pantry('dill'), pantry('salt')], list)
    expect(items.map(i => [i.key, i.state, i.got])).toEqual([['dill', 'need', true], ['rice', 'need', true]])
  })
  it('a run-out item is low to nobody', () => { expect(buildList([], [{ ...pantry('rice', true), low: true }], undefined)[0]).toMatchObject({ why: 'out', low: false, state: 'need' }) })
  it('names what a recipe used from the pantry', () => {
    const r = recipe('r-u', 'X', ['2 tablespoons light olive oil', '1 red bell pepper', '2 cloves garlic, minced', 'Sauce:', '1 tsp cumin'])
    expect(usedFrom(r, [pantry('olive oil'), pantry('pepper'), pantry('garlic'), pantry('cumin', true), pantry('rice')]).map(p => p.name)).toEqual(['olive oil', 'garlic'])
  })
})

describe('spice-rack wordings', () => {
  const key = (line: string) => readLine(line).map(x => x.key).join('|')
  it('puts one jar under one name', () => {
    expect(key('1/2 tsp chile flakes')).toBe('red pepper flake')
    expect(key('1 teaspoon red-pepper flakes')).toBe('red pepper flake')
    expect(key('1 teaspoon sweet or hot paprika')).toBe('paprika')
    expect(key('Freshly grated nutmeg')).toBe('ground nutmeg')
    expect(key('2 tablespoons Shaoxing rice wine')).toBe('shaoxing wine')
    expect(key('1 tablespoon Chinkiang vinegar')).toBe('black vinegar')
    expect(key('1½ cups (255g) any color quinoa')).toBe('quinoa')
  })
  it('keeps different things apart', () => {
    expect(key('1 tsp chilli powder')).toBe('chilli powder')
    expect(key('1 tsp chili powder')).toBe('chili powder')
    expect(key('1 tsp smoked paprika')).toBe('smoked paprika')
    expect(key('2 cumin seeds')).toBe('cumin seed')
    expect(key('3 star anise')).toBe('star anise')
    expect(key('1 cinnamon stick')).toBe('cinnamon stick')
  })
})
