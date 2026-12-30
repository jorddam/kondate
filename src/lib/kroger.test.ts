import { describe, expect, it } from 'vitest'
import { chooseText, cleanUrl, gather, inTurns, keepers, lookups, pantryName, readAlts, searchWide, subOf, leftAtHome, readChoices, readHave, readTerms, rowsFor, stocked, termsText, toSend, total, type Product } from './kroger'
import { blank } from './merge'
import type { PantryItem } from './types'
import type { ShopItem } from './shopping'

const row = (key: string, line = '', more: Partial<ShopItem> = {}): ShopItem => ({ key, name: key, lines: line ? [{ recipe: 'r', from: 'R', line }] : [], state: 'need', why: '', pantry: null, got: false, low: false, ...more })
const prod = (upc: string, price: number): Product => ({ upc, name: 'P' + upc, brand: '', size: '8 oz', price, regular: price, byWeight: false, stock: '' })

describe('the Kroger cart', () => {
  it('takes only https addresses, and only the site part', () => {
    expect(cleanUrl(' kondate.me.workers.dev/ ')).toBe('https://kondate.me.workers.dev'); expect(cleanUrl('https://a.workers.dev/x?y')).toBe('https://a.workers.dev')
    for (const t of ['', 'http://a.dev', 'nonsense', 'javascript:alert(1)']) expect(cleanUrl(t)).toBe('')
  })
  it('shops for the right rows', () => {
    const items = [row('a'), row('b'), row('c'), row('d'), row('e', '', { got: true }), row('f', '', { state: 'have' })], where = { b: 'kroger', c: 'saraga', d: 'skip' } as const
    expect(rowsFor(items, where, 'kroger').map(i => i.key)).toEqual(['b']); expect(rowsFor(items, where, 'all').map(i => i.key)).toEqual(['a', 'b'])
  })
  it('falls back to the row name for a search', () => {
    const rows = [row('scallion'), row('eggs')]
    expect(readTerms({ items: [{ n: 1, q: 'green onions' }, { n: 7, q: 'made up' }, { n: 2, q: '' }] }, rows)).toEqual(['green onions', 'eggs']); expect(readTerms(null, rows)).toEqual(['scallion', 'eggs'])
  })
  it('accepts only products that were found', () => {
    const rows = [row('a', '1 a'), row('b'), row('c'), row('d')], found = [[prod('1', 2), prod('2', 1.5)], [prod('3', 1)], [], [prod('1', 2)]]
    const l = readChoices({ items: [{ n: 1, c: 2, qty: 3, note: '' }, { n: 2, c: 9, qty: 1, note: '' }, { n: 3, c: 1, qty: 1, note: '' }, { n: 4, c: 1, qty: 900, note: 'big' }] }, rows, found)
    expect(l.map(x => [x.at, x.qty, x.on])).toEqual([[1, 3, true], [-1, 1, false], [-1, 1, false], [0, 24, true]]); expect(total(l)).toBeCloseTo(4.5 + 48)
    expect(readChoices('nope', rows, found).every(x => !x.on)).toBe(true); expect(chooseText(rows, found)).toContain('2) P2 | 8 oz | $1.50')
  })
  it('joins two rows that chose one product, and leaves out unticked ones', () => {
    const l = readChoices({ items: [{ n: 1, c: 1, qty: 1 }, { n: 2, c: 1, qty: 2 }, { n: 3, c: 1, qty: 1 }] }, [row('a'), row('b'), row('c')], [[prod('1', 2)], [prod('1', 2)], [prod('5', 2)]])
    l[2].on = false; expect(toSend(l)).toEqual([{ upc: '1', quantity: 3 }])
  })
  it('checks the list against the pantry, and only believes answers that point at real rows and real pantry entries', () => {
    const jar = (name: string, more: Partial<PantryItem> = {}): PantryItem => ({ ...(blank('pantry', 'k-' + name.replace(/ /g, '-')) as PantryItem), name, ...more })
    const shelf = stocked([jar('caster sugar'), jar('black soy sauce', { low: true }), jar('saffron', { out: true }), jar('old', { deleted: true })])
    expect(shelf.map(p => p.name)).toEqual(['caster sugar', 'black soy sauce'])
    const rows = [row('superfine sugar', '1 cup superfine sugar'), row('dark soy sauce'), row('eggs'), row('saffron')]
    expect(termsText(rows, shelf)).toBe('1. superfine sugar: 1 cup superfine sugar\n2. dark soy sauce: dark soy sauce\n3. eggs: eggs\n4. saffron: saffron\n\nPANTRY\nP1. caster sugar\nP2. black soy sauce'); expect(termsText(rows)).not.toContain('PANTRY')
    const have = readHave({ have: [{ n: 1, p: 1, sure: true }, { n: 2, p: 'P2', sure: false }, { n: 3, p: 9, sure: true }, { n: 9, p: 1, sure: true }, { n: 1, p: 2, sure: true }, { n: 4, p: 1, sure: 'yes' }, null] }, rows, shelf)
    expect(have).toEqual([{ id: 'k-caster-sugar', name: 'caster sugar', sure: true, low: false }, { id: 'k-black-soy-sauce', name: 'black soy sauce', sure: false, low: true }, null, { id: 'k-caster-sugar', name: 'caster sugar', sure: false, low: false }])
    expect(readHave('nope', rows, shelf)).toEqual([null, null, null, null]); expect(readHave({ have: [{ n: 1, p: 1, sure: true }] }, rows, [])).toEqual([null, null, null, null])
    // a row the pantry surely covers starts unticked but keeps its product, so ticking it buys it; an unsure one stays ticked
    const found = rows.map((_, i) => [prod(String(i), 2)]), l = readChoices({ items: rows.map((_, i) => ({ n: i + 1, c: 1, qty: 1, note: '' })) }, rows, found, have)
    expect(l.map(x => [x.on, x.at, x.have?.name ?? ''])).toEqual([[false, 0, 'caster sugar'], [true, 0, 'black soy sauce'], [true, 0, ''], [true, 0, 'caster sugar']])
    expect(leftAtHome(l).map(x => x.key)).toEqual(['superfine sugar']); expect(total(l)).toBe(6); expect(toSend(l).length).toBe(3)
    l[0].on = true; expect(leftAtHome(l)).toEqual([]); l[2].on = false; expect(leftAtHome(l)).toEqual([])
    expect(readChoices({ items: [] }, rows, found).every(x => x.have === null)).toBe(true)
  })
  it('looks for substitutes too, lists them after the thing itself, and says when one is chosen', () => {
    const rows = [row('sherry vinegar', '3 tbsp sherry vinegar'), row('eggs'), row('pepitas')], words = ['sherry vinegar', 'eggs', 'pepitas']
    const alts = readAlts({ items: [{ n: 1, q: 'x', alt: ['Red wine vinegar', 'red wine vinegar', ' rice  vinegar ', 'third'] }, { n: 2, q: 'x', alt: ['Eggs', 7, ''] }, { n: 3, q: 'x', alt: 'pumpkin seeds' }, { n: 9, q: 'x', alt: ['nothing'] }, { n: 1, q: 'x', alt: ['later'] }] }, rows, words)
    expect(alts).toEqual([['Red wine vinegar', 'rice vinegar'], [], []]); expect(readAlts(null, rows, words)).toEqual([[], [], []])
    const jobs = lookups(words, [['red wine vinegar'], [], ['pumpkin seeds']])
    expect(jobs.map(j => `${j.row}:${j.q}:${j.sub}`)).toEqual(['0:sherry vinegar:', '0:red wine vinegar:red wine vinegar', '1:eggs:', '2:pepitas:', '2:pumpkin seeds:pumpkin seeds'])
    const many = [1, 2, 3, 4, 5, 6].map(k => prod('9' + k, k))
    const found = gather(3, jobs, [[prod('1', 4)], [prod('1', 4), ...many], [prod('2', 3)], [], [prod('3', 5)]])
    expect(found.map(f => f.map(p => p.upc + (p.sub ? '~' + p.sub : '')))).toEqual([['1', '91~red wine vinegar', '92~red wine vinegar', '93~red wine vinegar', '94~red wine vinegar'], ['2'], ['3~pumpkin seeds']])
    expect(chooseText(rows, found)).toContain('  2) [SUBSTITUTE: red wine vinegar] P91 | 8 oz | $1.00'); expect(chooseText(rows, found)).toContain('  1) P1 | 8 oz')
    const l = readChoices({ items: [{ n: 1, c: 2, qty: 1, note: '' }, { n: 2, c: 1, qty: 1, note: '' }, { n: 3, c: 1, qty: 1, note: '' }] }, rows, found)
    expect(l.map(subOf)).toEqual(['red wine vinegar', '', 'pumpkin seeds']); expect(l.every(x => x.on)).toBe(true)
    l[0].at = 0; expect(subOf(l[0])).toBe(''); l[2].at = -1; expect(subOf(l[2])).toBe('')
  })
  it('asks again with fewer words when the store finds nothing for all of them', async () => {
    const asked: string[] = [], shelf: Record<string, Product[]> = { 'green lentils': [prod('1', 3)], parsley: [prod('2', 1)], 'smoked paprika': [prod('3', 2)] }
    const search = async (q: string) => { asked.push(q); return shelf[q] ?? [] }
    expect((await searchWide('French green lentils', 's', search)).map(p => p.upc)).toEqual(['1']); expect(asked).toEqual(['French green lentils', 'green lentils'])
    asked.length = 0; expect((await searchWide(' fresh  flat-leaf parsley ', 's', search)).map(p => p.upc)).toEqual(['2']); expect(asked).toEqual(['fresh flat-leaf parsley', 'flat-leaf parsley', 'parsley'])
    asked.length = 0; expect((await searchWide('smoked paprika', 's', search)).map(p => p.upc)).toEqual(['3']); expect(asked).toEqual(['smoked paprika'])
    asked.length = 0; expect(await searchWide('dragon fruit', 's', search)).toEqual([]); expect(asked).toEqual(['dragon fruit', 'fruit'])
    asked.length = 0; expect(await searchWide('rice in oz', 's', search)).toEqual([]); expect(asked).toEqual(['rice in oz', 'in oz'])
    await expect(searchWide('green lentils', 's', async () => { throw new Error('down') })).rejects.toThrow('down')
  })
  it('marks pantry items, and names them for what is really bought', () => {
    const rows = [row('smoked paprika'), row('parsley'), row('sherry vinegar'), row('French green lentils'), row('tahini')]
    const found = [[prod('1', 4), prod('1b', 5)], [prod('2', 1)], [prod('3', 3), { ...prod('3s', 2), sub: 'red wine vinegar' }], [prod('4', 3)], [prod('5', 6)]]
    const l = readChoices({ items: [{ n: 1, c: 1, qty: 1, note: '', keep: true, as: ' Smoked  paprika ' }, { n: 2, c: 1, qty: 1, note: '', keep: false, as: 'parsley' }, { n: 3, c: 2, qty: 1, note: '', keep: true, as: 'red wine vinegar' },
      { n: 4, c: 1, qty: 1, note: '', keep: true, as: 'green lentils' }, { n: 5, c: 0, qty: 1, note: '', keep: 'yes', as: 'tahini' }] }, rows, found)
    expect(l.map(x => [x.keep, x.as, x.pick])).toEqual([[true, 'Smoked paprika', 0], [false, '', 0], [true, 'red wine vinegar', 1], [true, 'green lentils', 0], [false, '', -1]])
    expect(keepers(l).map(pantryName)).toEqual(['Smoked paprika', 'red wine vinegar', 'green lentils'])
    l[0].at = 1; l[2].at = 0; l[3].on = false   // another paprika picked by hand; the real sherry vinegar picked after all; lentils unticked
    expect(keepers(l).map(pantryName)).toEqual(['smoked paprika', 'sherry vinegar'])
    expect(readChoices({ items: [] }, rows, found).every(x => !x.keep && x.as === '')).toBe(true)
  })
  it('keeps order when working a few at a time', async () => { expect(await inTurns([3, 1, 2], 2, async n => { await new Promise(r => setTimeout(r, n * 3)); return n * 2 })).toEqual([6, 2, 4]) })
})
